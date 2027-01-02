/** Sample data for the Assessments tab on Students: a class of fifty's results, as drawn for Edwin on 2 January 2027. */
import type { SampleResults } from '@/features/teacher/learners/results/AssessmentsTab';
import type { SampleOutcomes } from '@/features/teacher/learners/results/OutcomesTab';
import type { Outcome, TopicDetail } from '@/features/teacher/learners/results/outcomes-data';
import type { Learner, Question, Work, WorkResult } from '@/features/teacher/learners/results/results-data';
import type { SampleSupport } from '@/features/teacher/learners/results/SupportTab';
import type { Help } from '@/features/teacher/learners/results/helps-data';
import type { SampleHelps } from '@/features/teacher/learners/results/HelpsTab';
import type { Support, SupportLearner } from '@/features/teacher/learners/results/support-data';
import { bandOf } from '@/lib/bands';

const LOW = [
  ['Musa Wafula', 28], ['Mark Okot', 34], ['Joy Namono', 41], ['Brian Ssemakula', 42], ['Aisha Nansubuga', 43], ['Ivan Ochieng', 44], ['Ruth Adong', 44],
  ['Denis Mugisha', 45], ['Faith Atuhaire', 45], ['Samuel Kato', 46], ['Lydia Achieng', 46], ['Moses Opio', 46], ['Gloria Nakato', 47], ['Peter Wasswa', 47],
  ['Esther Apio', 47], ['Joel Byaruhanga', 48], ['Sharon Akello', 48], ['Timothy Lubega', 48], ['Winnie Nabukenya', 49],
] as const;
const MIDDLE = [
  ['Allan Tumusiime', 50], ['Brenda Kyomuhendo', 50], ['Calvin Odongo', 50], ['Diana Namugga', 51], ['Edgar Mwesigwa', 51], ['Fiona Aber', 51], ['George Kiggundu', 51],
  ['Hadijah Nantongo', 52], ['Isaac Rwothomio', 52], ['Janet Asiimwe', 52], ['Kevin Otim', 52], ['Lillian Birungi', 53], ['Martin Okello', 53], ['Naomi Kansiime', 53],
  ['Oscar Ssebunya', 53], ['Patricia Alum', 54], ['Quinton Jjuuko', 54], ['Rebecca Nalwoga', 54], ['Simon Ekwaru', 55], ['Tracy Mirembe', 55], ['Umar Kasozi', 56],
  ['Viola Anyango', 57], ['William Musoke', 58], ['Zainab Nakimera', 59],
] as const;
const HIGH = [['Daniel Okello', 81], ['Grace Akol', 83], ['Henry Bbosa', 86], ['Peace Nabirye', 91], ['Stella Auma', 96]] as const;
const NOT_MARKED = ['Yusuf Lule', 'Agnes Chebet'] as const;
const PEOPLE = [...LOW, ...MIDDLE, ...HIGH];
const AVERAGE = PEOPLE.reduce((sum, [, p]) => sum + p, 0) / PEOPLE.length;

const mean = (values: readonly number[]) => values.reduce((a, b) => a + b, 0) / values.length;
const held = (v: number) => Math.min(100, Math.max(0, Math.round(v)));

/** Each learner's percentage on a question the class averaged `target` on: those who did better overall did better on it. */
function spread(target: number): number[] {
  let lift = 0;
  const at = () => PEOPLE.map(([, p]) => held(target + lift + (p - AVERAGE)));
  for (let i = 0; i < 20 && Math.round(mean(at())) !== target; i += 1) lift += target - mean(at());
  return at();
}

interface Ask {
  readonly topic: string;
  readonly outcome: string;
  readonly percent: number;
  readonly name?: string;
  readonly detail?: string;
  readonly doubt?: Question['doubt'];
}

const SUBJECT = 'Mathematics';
let next = 0;

function work(kind: Work['kind'], title: string, set: string, marked: string, asks: readonly Ask[], rubric = false): WorkResult {
  next += 1;
  const columns = asks.map((a) => spread(a.percent));
  const overall = asks.length === 5 ? PEOPLE.map(([, p]) => p) : PEOPLE.map((_, i) => Math.round(mean(columns.map((c) => c[i]))));
  const results: Learner[] = [
    ...PEOPLE.map(([name], i) => ({ id: i + 1, name, percent: overall[i], band: bandOf(overall[i]), parts: Object.fromEntries(columns.map((c, n) => [`q${n + 1}`, c[i]])) })),
    ...NOT_MARKED.map((name, i) => ({ id: PEOPLE.length + i + 1, name, percent: null, band: 'unknown' as const, parts: {} })),
  ];
  const below = (values: readonly number[]) => values.filter((v) => v < 50).length * 2 >= values.length;
  const questions: Question[] = asks.map((a, i) => ({
    key: `q${i + 1}`, number: i + 1, name: a.name ?? a.outcome, detail: a.detail ?? '', topic: a.topic, outcome: a.outcome, topic_id: 100 + i, outcome_id: 1000 + next * 10 + i,
    tried: PEOPLE.length, percent: a.percent, band: below(columns[i]) ? 'reteach' : a.percent < 50 ? 'practice' : bandOf(a.percent), doubt: a.doubt ?? null, checked: false,
  }));
  const average = Math.round(mean(overall));
  return {
    key: `work-${next}`, kind, title, subject: SUBJECT, topics: [...new Set(asks.map((a) => a.topic))], set_at: set, marked_at: marked, learners: results.length, rubric, questions, results,
    summary: {
      marked: PEOPLE.length, average, highest: Math.max(...overall), lowest: Math.min(...overall), band: below(overall) ? 'reteach' : bandOf(Math.max(average, 50)),
      support: overall.filter((p) => p < 50).length, ready: overall.filter((p) => p >= 80).length, outcomes: asks.length,
      reteach: questions.filter((q) => q.band === 'reteach' && q.doubt === null).length,
    },
  };
}

const WORKS = [
  work('test', 'End-of-topic test: Quadratic equations', '2027-02-10T06:00:00Z', '2027-02-12T12:00:00Z', [
    { topic: 'Factorisation', outcome: 'Factorise a quadratic expression', percent: 92 },
    { topic: 'Completing the square', outcome: 'Write a quadratic in completed-square form', percent: 43 },
    { topic: 'Quadratic formula', outcome: 'Solve an equation with the formula', percent: 38 },
    { topic: 'Graphs', outcome: 'Read the roots from a graph', percent: 67 },
    {
      topic: 'Word problems', outcome: 'Model a real situation with a quadratic', percent: 24, doubt: { best: 12, best_missed: 10 },
      name: 'A rectangular garden is 3 m longer than it is wide and covers 40 square metres. Form an equation and find its width.',
      detail: 'x(x + 3) = 40 (2)\nx = 5, so the width is 5 m (2)',
    },
  ]),
  work('exercise', 'Practice: Linear equations', '2027-02-03T06:00:00Z', '2027-02-05T12:00:00Z', [
    { topic: 'Linear equations', outcome: 'Solve an equation with brackets', percent: 88, name: 'Solve 3(x − 2) = 12.' },
    { topic: 'Linear equations', outcome: 'Solve an equation with fractions', percent: 80, name: 'Solve x/4 + 1 = 6.' },
  ]),
  work('activity', 'Activity of Integration: Planning a school garden', '2027-01-27T06:00:00Z', '2027-02-02T12:00:00Z', [
    { topic: 'Geometry', outcome: 'Find the area of a compound shape', percent: 78, name: 'Accuracy', detail: 'The areas and costs are right.' },
    { topic: 'Geometry', outcome: 'Explain a choice with figures', percent: 72, name: 'Reasoning', detail: 'Each choice is explained from the figures.' },
  ], true),
  work('past_paper', 'Maple practice: Probability and statistics', '2027-01-20T06:00:00Z', '2027-01-26T12:00:00Z', [
    { topic: 'Probability', outcome: 'Find the chance of two events', percent: 58 },
    { topic: 'Statistics', outcome: 'Read a cumulative frequency graph', percent: 38 },
    { topic: 'Statistics', outcome: 'Find a median from a table', percent: 61 },
  ]),
];

let topicId = 200;

/** A topic the class averaged `average` on, and its outcomes by how many show it, nearly do and need practice. */
function topic(name: string, strand: string, assessed: number, average: number, title: string, outcomes: readonly (readonly [string, number, number, number])[]): TopicDetail {
  topicId += 1;
  const percents = spread(average).slice();
  const known = PEOPLE.length - assessed;
  // The learners left unassessed are taken from the middle, so the average stays.
  const shownAt = (i: number) => i < 22 - known || i >= 22;
  const results = [...PEOPLE.map(([who], i) => ({ id: i + 1, name: who, percent: shownAt(i) ? percents[i] : null })), ...NOT_MARKED.map((who, i) => ({ id: PEOPLE.length + i + 1, name: who, percent: assessed > PEOPLE.length ? average : null }))].map((l) => ({
    ...l, so_far: false, band: bandOf(l.percent),
  }));
  const standing = (words: string, shown: number, nearly: number, practice: number, n: number): Outcome => ({
    id: topicId * 10 + n, name: words, shown, nearly, practice,
    learners: PEOPLE.slice(0, shown + nearly + practice).map(([who], i) => ({
      id: i + 1, name: who, level: i < practice ? 'further_practice' : i < practice + nearly ? 'developing' : 'demonstrating', work: title, at: '2027-02-12T12:00:00Z',
    })),
  });
  const enough = assessed >= 5;
  return {
    id: topicId, name, strand, level: 'Senior 3', subject: SUBJECT, learners: results.length, tried: assessed, assessed, average: enough ? average : null,
    band: !enough ? 'unknown' : average < 50 ? 'reteach' : bandOf(average), outcomes: outcomes.map(([words, a, b, c], n) => standing(words, a, b, c, n)), results,
  };
}

const TEST = 'End-of-topic test: Quadratic equations';
const TOPICS = [
  topic('Linear equations', 'Algebra', 46, 84, 'Practice: Linear equations', [['Solve an equation with brackets', 41, 4, 1], ['Solve an equation with fractions', 36, 8, 2]]),
  topic('Quadratic equations', 'Algebra', 48, 47, TEST, [
    ['Factorise a quadratic expression', 39, 7, 2], ['Write a quadratic in completed-square form', 15, 14, 19], ['Solve an equation with the formula', 12, 13, 23], ['Choose the best method for an equation', 0, 0, 0],
  ]),
  topic('Probability', 'Statistics and probability', 45, 58, 'Maple practice: Probability and statistics', [['Find the chance of two events', 20, 15, 10]]),
  topic('Geometry', 'Geometry and measures', 50, 76, 'Activity of Integration: Planning a school garden', [['Find the area of a compound shape', 35, 10, 3], ['Explain a choice with figures', 30, 13, 5]]),
  topic('Statistics', 'Statistics and probability', 41, 38, 'Maple practice: Probability and statistics', [['Read a cumulative frequency graph', 9, 10, 22], ['Find a median from a table', 21, 12, 8]]),
  topic('Matrices', 'Algebra', 3, 60, 'Practice: Matrices', [['Multiply two matrices', 1, 1, 1]]),
];

const TERM = { id: 1, name: 'Term 1', year: '2027', starts: '2027-01-18', ends: '2027-04-16', active: true };

interface Set {
  readonly topic: string;
  readonly outcome: string;
  readonly people: readonly number[];
  readonly stage: Support['stage'];
  readonly each: (i: number) => Partial<SupportLearner>;
  readonly days: readonly [set: string, due: string, review: string];
  readonly next?: string;
  readonly squad?: string;
  readonly class?: string;
  readonly studies: readonly string[];
}

/** One thing set for a group, as the Support tab lists it. */
function support({ topic: name, outcome, people, stage, each, days: [set_on, due_on, review_on], next: next_on = '', squad = '', class: group = '', studies }: Set, n: number): Support {
  const learners = people.map((i): SupportLearner => ({ id: i + 1, name: PEOPLE[i][0], stage: 'in_progress', reason: '', before: 'further_practice', level: '', next_on: '', family: '', ...each(i) }));
  const count = (...stages: SupportLearner['stage'][]) => learners.filter((l) => stages.includes(l.stage)).length;
  return {
    key: `support-${n + 1}`, subject: SUBJECT, topic: name, topic_id: null, outcome, outcome_id: null, purpose: 'support', class: group, squad, set_on, due_on, review_on, stage, next_on, learners,
    finished: learners.length - count('in_progress'), checked: count('improved', 'kept', 'needs_you'), improved: count('improved'), kept: count('kept'),
    studies: studies.map((title, i) => ({ id: (n + 1) * 10 + i, kind: 'exercise', title })),
  };
}

const upTo = (n: number, from = 0): number[] => Array.from({ length: n }, (_, i) => from + i);

const SUPPORT: readonly Support[] = (
  [
    { topic: 'Reading scales', outcome: 'Read a scale between two marks', people: [1], stage: 'needs_you', each: () => ({ stage: 'needs_you', reason: 'talk', level: 'further_practice' }), days: ['2027-02-08', '2027-02-15', '2027-02-19'], studies: ['Scales on a map, step by step', 'Reading scales'] },
    { topic: 'Quadratic formula', outcome: 'Solve an equation with the formula', people: upTo(23), stage: 'waiting', each: (i) => ({ stage: i < 18 ? 'finished' : 'in_progress', family: i % 5 === 0 ? 'helped' : i % 2 === 0 ? 'seen' : '' }), days: ['2027-02-19', '2027-02-26', '2027-03-02'], studies: ['Factorising, step by step', 'Using the formula'] },
    { topic: 'Completing the square', outcome: 'Write a quadratic in completed-square form', people: upTo(6, 20), stage: 'in_progress', each: (i) => ({ stage: i < 23 ? 'finished' : 'in_progress' }), days: ['2027-02-19', '2027-02-26', '2027-03-02'], squad: 'Algebra Aces', studies: ['Completing the square in four steps'] },
    { topic: 'Ratios', outcome: 'Share an amount in a given ratio', people: upTo(26), stage: 'improved', each: (i) => ({ stage: i < 21 ? 'improved' : 'finished', level: i < 21 ? 'demonstrating' : '' }), days: ['2027-02-01', '2027-02-08', '2027-02-12'], next: '2027-03-09', class: 'Senior 3 East', studies: ['Sharing in a ratio', 'Ratios at the market'] },
    { topic: 'Linear graphs', outcome: 'Draw a line from its equation', people: upTo(8, 10), stage: 'kept', each: () => ({ stage: 'kept', level: 'demonstrating' }), days: ['2027-01-25', '2027-02-01', '2027-02-05'], next: '2027-04-05', studies: ['Lines and their equations'] },
  ] satisfies Set[]
).map(support);

const HELPS: readonly Help[] = [
  { kind: 'practice', learners: 31, before: 56, after: 78, change: 22 },
  { kind: 'video', learners: 18, before: 42, after: 76, change: 34 },
  { kind: 'squad', learners: 12, before: 51, after: 81, change: 30 },
  { kind: 'textbook', learners: 9, before: 48, after: 59, change: 11 },
  { kind: 'recording', learners: 3, before: null, after: null, change: null },
];

export const classResults: SampleResults & SampleOutcomes & SampleSupport & SampleHelps = {
  helps: HELPS,
  support: SUPPORT,
  topics: TOPICS,
  results: {
    classes: [
      { id: 1, title: 'Senior 3 East', level: 'Senior 3', subject: SUBJECT, learners: 26 },
      { id: 2, title: 'Senior 3 West', level: 'Senior 3', subject: SUBJECT, learners: 24 },
    ],
    terms: [TERM],
    assessments: WORKS.map(({ rubric: _rubric, questions: _questions, results: _results, ...w }) => w),
  },
  works: Object.fromEntries(WORKS.map((w) => [w.key, w])),
  study: {
    topics: [{ id: 100, name: 'Factorisation' }, { id: 101, name: 'Completing the square' }, { id: 102, name: 'Quadratic formula' }, { id: 103, name: 'Graphs' }, { id: 104, name: 'Word problems' }],
    options: [
      { kind: 'video', ref: '', content_item: 'sample-video', title: 'Factorising, step by step', what: 'Video lesson', minutes: 12, questions: 0, on_outcome: false, set_for: 0, suggested: true },
      { kind: 'exercise', ref: 'exercise:1', content_item: '', title: 'Using the formula', what: 'Exercise', minutes: 20, questions: 10, on_outcome: true, set_for: 0, suggested: true },
      { kind: 'library_item', ref: '', content_item: 'sample-book', title: 'New General Mathematics 3, chapter 6', what: 'Textbook', minutes: 25, questions: 0, on_outcome: false, set_for: 0, suggested: false },
    ],
    squads: [{ id: 1, name: 'Algebra Aces', learners: 6 }],
  },
};
