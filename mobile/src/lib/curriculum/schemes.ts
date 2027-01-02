import type { components } from '@/lib/api/schema';

/**
 * Schemes of work and lesson plans (docs/curriculum-cbc.md phase 6d; specification §47–48): what the Curriculum
 * page needs to list, edit, check and review them. The server checks the same rules; these let a form say what is
 * wrong before it sends.
 */

export type SchemesPage = components['schemas']['SchemesPage'];
export type SchemeSummary = components['schemas']['SchemeSummary'];
export type SchemeChoice = components['schemas']['SchemeChoice'];
export type Scheme = components['schemas']['Scheme'];
export type SchemeWeek = components['schemas']['SchemeWeek'];
export type SchemeWeekInput = components['schemas']['SchemeWeekInput'];
export type SchemeStatus = components['schemas']['SchemeStatus'];
export type SchemeReviewDecision = components['schemas']['SchemeReviewInput']['decision'];
export type LessonPlan = components['schemas']['LessonPlan'];
export type LessonPlanInput = components['schemas']['LessonPlanInput'];
export type LessonResource = components['schemas']['LessonResource'];
export type LessonStrategy = NonNullable<LessonPlanInput['strategies']>[number];

type Tone = 'neutral' | 'accent' | 'good' | 'warning' | 'danger' | 'info';

export const STATUS: Record<SchemeStatus, { label: string; tone: Tone }> = {
  draft: { label: 'Draft', tone: 'neutral' },
  submitted: { label: 'Waiting for Approval', tone: 'info' },
  approved: { label: 'Approved', tone: 'good' },
  changes_requested: { label: 'Changes Requested', tone: 'warning' },
};

/** What a scheme is, and never more: the school's plan, since Maple holds no official timings. */
export const SCHEME_NOTICE =
  'Built by your school from the verified curriculum. Maple holds no official timings, so the weeks are your school’s plan, not an official national scheme of work.';

/** The learner-centred strategies a lesson may use (the server's LessonStrategies). */
export const LESSON_STRATEGIES: readonly { key: LessonStrategy; label: string }[] = [
  { key: 'discussion', label: 'Discussion' },
  { key: 'demonstration', label: 'Demonstration' },
  { key: 'inquiry', label: 'Inquiry' },
  { key: 'experiment', label: 'Experiment' },
  { key: 'group_work', label: 'Group Work' },
  { key: 'role_play', label: 'Role Play' },
  { key: 'field_work', label: 'Field Work' },
  { key: 'problem_solving', label: 'Problem Solving' },
  { key: 'question_and_answer', label: 'Question and Answer' },
  { key: 'case_study', label: 'Case Study' },
  { key: 'storytelling', label: 'Storytelling' },
  { key: 'brainstorming', label: 'Brainstorming' },
];

export const MAX_WEEK = 20;
export const MAX_PERIODS = 40;
export const MAX_LESSON_MINUTES = 240;
export const MAX_SCHEME_NOTE = 1000;

/** An approver's colleagues' submitted schemes, the reader's own, then the rest of the school's. */
export function groupSchemes(schemes: readonly SchemeSummary[]) {
  return {
    waiting: schemes.filter((s) => !s.mine && s.status === 'submitted'),
    mine: schemes.filter((s) => s.mine),
    school: schemes.filter((s) => !s.mine && s.status !== 'submitted'),
  };
}

/** The scheme a new lesson plan goes into: the teacher's own latest that isn't waiting for approval, else their latest. */
export function schemeToPlan(schemes: readonly SchemeSummary[]): number | null {
  const mine = [...groupSchemes(schemes).mine].sort((a, b) => b.id - a.id);
  return (mine.find((s) => s.status !== 'submitted') ?? mine[0])?.id ?? null;
}

function count(n: number, one: string, many: string, none?: string): string {
  if (n === 0 && none) return none;
  return `${n} ${n === 1 ? one : many}`;
}

/** A scheme in a list: its term, weeks and lesson plans, and whose it is when it is not the reader's. */
export function schemeLine(s: SchemeSummary): string {
  const parts = [s.term_name, count(s.weeks, 'week', 'weeks'), count(s.lessons, 'lesson plan', 'lesson plans', 'No lesson plans')];
  if (!s.mine) parts.push(s.author_name);
  return parts.join(' · ');
}

/** A week's topic: the official one, or the supplementary one marked as such. */
export function weekTopic(w: Pick<SchemeWeek, 'topic_id' | 'topic_name' | 'supplementary_topic'>): string {
  return w.topic_id != null ? w.topic_name : `${w.supplementary_topic} (supplementary)`;
}

/** Weeks as the server saves them. */
export function toWeekInputs(weeks: readonly SchemeWeek[]): SchemeWeekInput[] {
  return weeks.map((w) => ({
    id: w.id,
    week: w.week,
    topic_id: w.topic_id,
    supplementary_topic: w.supplementary_topic,
    subtopic: w.subtopic,
    competency: w.competency,
    learning_activities: w.learning_activities,
    teaching_resources: w.teaching_resources,
    assessment_methods: w.assessment_methods,
    periods: w.periods,
    reflection: w.reflection,
    outcome_ids: [...w.outcome_ids],
    element_ids: [...w.element_ids],
  }));
}

/** A new, empty week after the last (week 20 at most). */
export function blankWeek(weeks: readonly SchemeWeekInput[]): SchemeWeekInput {
  const last = weeks.reduce((n, w) => Math.max(n, w.week), 0);
  return {
    week: Math.min(last + 1, MAX_WEEK),
    topic_id: null,
    supplementary_topic: '',
    subtopic: '',
    competency: '',
    learning_activities: '',
    teaching_resources: '',
    assessment_methods: '',
    periods: null,
    reflection: '',
    outcome_ids: [],
    element_ids: [],
  };
}

/** The week on another topic: an official topic covers all its outcomes until the teacher narrows them; a
 * supplementary topic (null) has none. */
export function withTopic(w: SchemeWeekInput, topicId: number | null, topics: Scheme['topics']): SchemeWeekInput {
  if (topicId == null) return { ...w, topic_id: null, outcome_ids: [] };
  const topic = topics.find((t) => t.id === topicId);
  return { ...w, topic_id: topicId, supplementary_topic: '', outcome_ids: topic ? topic.outcomes.map((o) => o.id) : [] };
}

function weekProblem(w: SchemeWeekInput): string | null {
  const supplementary = (w.supplementary_topic ?? '').trim();
  if (!Number.isInteger(w.week) || w.week < 1 || w.week > MAX_WEEK) return 'a week is numbered 1 to 20.';
  if (w.periods != null && (w.periods < 0 || w.periods > MAX_PERIODS)) return 'a week has at most 40 periods.';
  if (w.topic_id != null && supplementary) return 'a week is on an official topic or a supplementary one, not both.';
  if (w.topic_id == null && !supplementary) return 'choose the week’s topic, or name a supplementary topic.';
  if (w.topic_id == null && (w.outcome_ids ?? []).length > 0) return 'a supplementary topic has no official learning outcomes.';
  return null;
}

/** The first week the server would refuse, and why. */
export function weeksProblem(weeks: readonly SchemeWeekInput[]): string | null {
  for (const w of weeks) {
    const problem = weekProblem(w);
    if (problem) return `Week ${w.week}: ${problem}`;
  }
  return null;
}

/** The ids with id added, or taken away if it was there. */
export function toggleId<T>(ids: readonly T[], id: T): T[] {
  return ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
}

export function reviewProblem(decision: SchemeReviewDecision, note: string): string | null {
  return decision === 'request_changes' && !note.trim() ? 'Say what should change.' : null;
}

/** A plan as the server saves it. */
export function planInput(p: LessonPlan): LessonPlanInput {
  return {
    title: p.title,
    strategies: p.strategies as LessonStrategy[],
    minutes: p.minutes,
    prior_learning: p.prior_learning,
    introduction: p.introduction,
    activities: p.activities,
    facilitation: p.facilitation,
    application: p.application,
    assessment: p.assessment,
    reflection: p.reflection,
    follow_up: p.follow_up,
    outcome_ids: [...p.outcome_ids],
    resources: p.resources.map((r) => ({ kind: r.kind, id: r.id })),
  };
}

export function planProblem(p: LessonPlanInput): string | null {
  if (!p.title.trim()) return 'Give the lesson a title.';
  if (p.minutes != null && (!Number.isInteger(p.minutes) || p.minutes < 1 || p.minutes > MAX_LESSON_MINUTES)) {
    return 'A lesson lasts 1 to 240 minutes.';
  }
  return null;
}

const ACTIVITY_KINDS: Record<string, string> = { integration: 'Activity of Integration', project: 'Project', practical: 'Practical' };

/** A resource by what it is: a library item, an activity (by its kind) or an exercise. */
export function resourceLabel(r: LessonResource): string {
  const kind = r.kind === 'library_item' ? 'Library' : r.kind === 'activity' ? (ACTIVITY_KINDS[r.detail] ?? 'Activity') : 'Exercise';
  return `${kind} · ${r.title}`;
}

export type MapleChapter = components['schemas']['MapleChapter'];

/** A chapter of Maple's own books a teacher opens beside a topic's lessons (docs/curriculum-ncdc.md N6d). */
export interface MapleBookRow {
  id: string;
  title: string;
  kind: string;
}

/**
 * The topic's approved chapters of Maple's learner's book and teacher's guide, as a scheme's week and a lesson plan
 * offer them: the learner's book first, and the guide marked as the teachers' own.
 */
export function mapleBooks(books: { chapter: MapleChapter | null; guide: MapleChapter | null } | undefined): MapleBookRow[] {
  if (!books) return [];
  return [
    books.chapter ? { id: books.chapter.id, title: books.chapter.title, kind: 'Learner’s book chapter' } : null,
    books.guide ? { id: books.guide.id, title: books.guide.title, kind: 'Teacher’s guide chapter · For teachers only' } : null,
  ].filter((row): row is MapleBookRow => row !== null);
}
