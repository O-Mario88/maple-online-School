/** What a teacher's classes did on each piece of work, in the words and order the Assessments tab shows it. */
import type { components } from '@/lib/api/schema';
import { type Band, BAND_LOOK, bandOf } from '@/lib/bands';
import { dayMonthYear, schoolDay, schoolTime, shortDate } from '@/lib/format/dates';
import { countOf } from '@/lib/plural';

export type Results = components['schemas']['ClassResults'];
export type Work = components['schemas']['ClassAssessment'];
export type WorkResult = components['schemas']['ClassResult'];
export type Question = components['schemas']['ClassQuestionResult'];
export type Learner = components['schemas']['ClassLearnerResult'];
export type StudyOptions = components['schemas']['StudyOptions'];
export type StudyOption = components['schemas']['StudyOption'];
type ResultClass = Results['classes'][number];

export interface Filters {
  /** '' every class, 'level:Senior 3' all of its streams, 'class:12' one class. */
  readonly group: string;
  readonly subject: string;
  /** A term's id, '' for every term. */
  readonly term: string;
  readonly kind: string;
  readonly topic: string;
  readonly band: string;
  /** What a line of support is waiting for. */
  readonly stage: string;
}

export const NO_FILTERS: Filters = { group: '', subject: '', term: '', kind: '', topic: '', band: '', stage: '' };

export interface Choice {
  readonly key: string;
  readonly label: string;
}

const KIND: Readonly<Record<Work['kind'], string>> = {
  assignment: 'Assignment',
  test: 'Test',
  past_paper: 'Past paper',
  activity: 'Activity',
  practical: 'Practical',
  project: 'Project',
  exercise: 'Exercise',
};

export const kindWords = (kind: Work['kind']): string => KIND[kind];

const unique = (values: readonly string[]): string[] => [...new Set(values.filter(Boolean))];

/** All of a level's streams together where it has more than one, then each class by its own name. */
export function groupChoices(classes: readonly ResultClass[]): Choice[] {
  const streams = (level: string) => classes.filter((c) => c.level === level).length;
  return [
    { key: '', label: 'All my classes' },
    ...unique(classes.map((c) => c.level))
      .filter((level) => streams(level) > 1)
      .map((level) => ({ key: `level:${level}`, label: `${level}, all streams` })),
    ...classes.map((c) => ({ key: `class:${c.id}`, label: c.title })),
  ];
}

export const subjectChoices = (classes: readonly ResultClass[]): Choice[] => [
  { key: '', label: 'All subjects' },
  ...unique(classes.map((c) => c.subject)).map((s) => ({ key: s, label: s })),
];

export const termChoices = (terms: Results['terms']): Choice[] => [
  { key: '', label: 'All terms' },
  ...terms.map((t) => ({ key: String(t.id), label: [t.name, t.year].filter(Boolean).join(', ') })),
];

const sorted = (values: readonly string[]): string[] => [...values].sort((a, b) => a.localeCompare(b));

export const bandChoices: readonly Choice[] = [{ key: '', label: 'Every result' }, ...(Object.keys(BAND_LOOK) as Band[]).map((b) => ({ key: b, label: BAND_LOOK[b].says }))];

export function moreChoices(works: readonly Work[]): { kinds: Choice[]; topics: Choice[]; bands: readonly Choice[] } {
  return {
    kinds: [{ key: '', label: 'Every kind of work' }, ...unique(works.map((w) => w.kind)).map((k) => ({ key: k, label: KIND[k as Work['kind']] }))],
    topics: [{ key: '', label: 'Every topic' }, ...sorted(unique(works.flatMap((w) => w.topics))).map((t) => ({ key: t, label: t }))],
    bands: bandChoices,
  };
}

/** The classes the filters leave, as the ids the API is asked for. */
export function chosenClasses(classes: readonly ResultClass[], f: Filters): number[] {
  return classes
    .filter((c) => f.group === '' || f.group === `class:${c.id}` || f.group === `level:${c.level}`)
    .filter((c) => f.subject === '' || c.subject === f.subject)
    .map((c) => c.id);
}

export const worksShown = (works: readonly Work[], f: Filters): Work[] =>
  works.filter((w) => (f.kind === '' || w.kind === f.kind) && (f.topic === '' || w.topics.includes(f.topic)) && (f.band === '' || w.summary.band === f.band));

/** "Marked 12 Feb 2027 · 48 of 50 learners marked. The 2 not marked are left out, never counted as zero." */
export function markedLine(w: Work): string {
  const { marked } = w.summary;
  const left = w.learners - marked;
  const when = w.marked_at ? `Marked ${dayMonthYear(w.marked_at)}` : `Set ${dayMonthYear(w.set_at)}`;
  const who = `${marked} of ${countOf(w.learners, 'learner')} marked.`;
  if (left <= 0) return `${when} · ${who}`;
  return `${when} · ${who} ${left === 1 ? 'The 1 not marked is' : `The ${left} not marked are`} left out, never counted as zero.`;
}

export const percentWords = (n: number | null): string => (n === null ? '—' : `${n}%`);

/** A paper names its questions by topic; where every question is on one topic, by what they ask. A rubric names its own lines. */
export function questionWords(q: Question, d: WorkResult): { title: string; under: string } {
  const oneTopic = new Set(d.questions.map((x) => x.topic)).size < 2;
  if (d.rubric) return { title: q.name, under: q.outcome || q.detail };
  if (oneTopic || !q.topic) return { title: q.name, under: q.outcome };
  return { title: q.topic, under: q.outcome || q.name };
}

/** The learners on one question, or on the whole work, the lowest first; those with no mark last. */
export function learnersBy(d: WorkResult, question: string | null): { learner: Learner; percent: number | null }[] {
  const of = (l: Learner) => (question === null ? l.percent : (l.parts[question] ?? null));
  return d.results
    .map((learner) => ({ learner, percent: of(learner) }))
    .sort((a, b) => (a.percent ?? 101) - (b.percent ?? 101) || a.learner.name.localeCompare(b.learner.name));
}

export const needSupport = (d: WorkResult): Learner[] => learnersBy(d, null).filter((x) => x.learner.band === 'reteach').map((x) => x.learner);
export const readyForMore = (d: WorkResult): Learner[] => learnersBy(d, null).filter((x) => x.learner.band === 'ready').map((x) => x.learner).reverse();

/** How a learner did on what the support is on: the average of their marks on its questions, or the whole work where no question is on it. */
function percentOn(d: WorkResult, l: Learner, target: Target | null): number | null {
  const on = target ? d.questions.filter((q) => (target.outcome ? q.outcome_id === target.outcome : q.topic_id === target.topic)) : [];
  if (on.length === 0) return l.percent;
  const got = on.flatMap((q) => l.parts[q.key] ?? []);
  return got.length > 0 ? got.reduce((a, b) => a + b, 0) / got.length : null;
}

/** Who a result picks out for support on something, or for a challenge on it. A learner with no mark is never picked. */
export function pickedFor(d: WorkResult, target: Target | null, purpose: Purpose): Learner[] {
  const band: Band = purpose === 'support' ? 'reteach' : 'ready';
  return d.results.filter((l) => bandOf(percentOn(d, l, target)) === band);
}

/** Why a question is to be looked at before the class is taught it again. */
export function doubtWords(q: Question): string {
  const look = 'See if the wording, the marking guide or a missing figure caused it.';
  if (!q.doubt) return look;
  const { best, best_missed: missed } = q.doubt;
  if (missed === 0) return `Hardly anyone got it right. ${look}`;
  return `${missed} of the ${countOf(best, 'learner')} who did best overall also missed it. ${look}`;
}

/** What support or a challenge can be on: the outcome a question tests, or its topic. */
export interface Target {
  readonly key: string;
  readonly label: string;
  /** The topic's own name: what a learner's plan and a parent's notice call it. */
  readonly name: string;
  readonly topic: number;
  readonly outcome: number | null;
}

export type Purpose = 'support' | 'challenge';

const targetKey = (topic: number, outcome: number | null) => `${topic}:${outcome ?? ''}`;

/** The work's own outcomes and topics, the weakest first for support and the strongest first for a challenge, then the class's other topics. */
export function targets(d: WorkResult, topics: StudyOptions['topics'], purpose: Purpose): Target[] {
  const nameOf = (id: number) => topics.find((t) => t.id === id)?.name;
  const sign = purpose === 'support' ? 1 : -1;
  const own = [...d.questions]
    // A question that may itself be the trouble is no reason to teach anything.
    .sort((a, b) => Number(a.doubt !== null) - Number(b.doubt !== null) || sign * ((a.percent ?? 101) - (b.percent ?? 101)))
    .flatMap((q) => (q.topic_id === null ? [] : [{ key: targetKey(q.topic_id, q.outcome_id), label: q.outcome || q.topic, name: q.topic || nameOf(q.topic_id) || q.outcome, topic: q.topic_id, outcome: q.outcome_id }]));
  const other = topics.map((t) => ({ key: targetKey(t.id, null), label: t.name, name: t.name, topic: t.id, outcome: null }));
  const seen = new Set<string>();
  return [...own, ...other].filter((t) => !seen.has(t.key) && seen.add(t.key));
}

/** "Exercise · 10 questions · 20 min. On this outcome" */
export function optionLine(o: StudyOption): string {
  const facts = [o.what, o.questions > 0 ? countOf(o.questions, 'question') : '', `${o.minutes} min`].filter(Boolean).join(' · ');
  const why = o.on_outcome ? 'On this outcome.' : '';
  const set = o.set_for > 0 ? `Already set for ${countOf(o.set_for, 'learner')}.` : '';
  return [facts, why, set].filter(Boolean).join('. ').replace('..', '.');
}

export const optionKey = (o: StudyOption): string => o.ref || o.content_item;

const DAY_MS = 24 * 60 * 60 * 1000;
const DAYS_OFFERED = 28;
export const FINISH_IN = 7;
export const CHECK_AFTER = 4;

/** A school day so many days after another, as YYYY-MM-DD. */
export const dayAfter = (day: string, n: number): string => schoolDay(new Date(Date.parse(schoolTime(day, 12)) + n * DAY_MS));

/** The next four weeks' days to choose from, starting the day after one. */
export const dayChoices = (after: string): Choice[] =>
  Array.from({ length: DAYS_OFFERED }, (_, i) => dayAfter(after, i + 1)).map((day) => ({ key: day, label: shortDate(schoolTime(day, 12)) }));
