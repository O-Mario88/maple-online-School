/** A class of fifty's results on a few pieces of work, for the tests of a piece of work's results. */
import type { Learner, Question, StudyOptions, WorkResult } from '@/features/teacher/results/results-data';
import type { Support, SupportLearner } from '@/features/teacher/results/support-data';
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
const CLASSES = [
  { id: 1, title: 'Senior 3 East', level: 'Senior 3', subject: SUBJECT, learners: 26 },
  { id: 2, title: 'Senior 3 West', level: 'Senior 3', subject: SUBJECT, learners: 24 },
];
let next = 0;

function work(kind: WorkResult['kind'], title: string, set: string, marked: string, asks: readonly Ask[], rubric = false): WorkResult {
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
    key: `work-${next}`, kind, title, subject: SUBJECT, topics: [...new Set(asks.map((a) => a.topic))], set_at: set, marked_at: marked, learners: results.length, classes: CLASSES, rubric, questions, results,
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

export const classResults: { readonly works: Readonly<Record<string, WorkResult>>; readonly support: readonly Support[]; readonly study: StudyOptions } = {
  support: SUPPORT,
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
