/**
 * What the teacher's marking workspace draws, to Edwin's design of 24 December 2026, and the figures it works out
 * from it. One shape serves the sample in the design build and the Go API's answer in the real one. Every count,
 * total and percentage on the page is worked out here from the submissions and the marks; none is typed.
 */
import type { Picture } from '@/components/picture';

/**
 * Where a learner's work stands. `not_handed_in` is nothing handed in before the due date has passed; the design's
 * "Missing" is the same once it has. The server decides which.
 */
export type MarkingStatus = 'assessed' | 'follow_up' | 'ai_ready' | 'resubmitted' | 'awaiting' | 'returned' | 'missing' | 'not_handed_in';
export type Tone = 'good' | 'bad' | 'info' | 'warning' | 'quiet';

/** One learner of the class in the queue. `submitted` is the day the work came in, or null where none has. */
export interface QueueRow {
  readonly id: string;
  readonly name: string;
  readonly face: Picture | null;
  readonly status: MarkingStatus;
  readonly score: number | null;
  readonly max: number;
  readonly submitted: string | null;
}

export type QueueFilter = 'all' | 'awaiting' | 'ai_ready' | 'marked' | 'returned' | 'resubmitted' | 'follow_up' | 'missing';

/** The queue's filters, in the order Edwin's design lists them. */
export const QUEUE_FILTERS: readonly { readonly key: QueueFilter; readonly label: string }[] = [
  { key: 'all', label: 'All submissions' },
  { key: 'awaiting', label: 'Awaiting marking' },
  { key: 'ai_ready', label: 'AI review ready' },
  { key: 'marked', label: 'Marked' },
  { key: 'returned', label: 'Returned for improvement' },
  { key: 'resubmitted', label: 'Resubmitted' },
  { key: 'follow_up', label: 'Follow-up required' },
  { key: 'missing', label: 'Missing submissions' },
];

const MARKED: readonly MarkingStatus[] = ['assessed', 'follow_up'];
/** Handed in and waiting for the teacher: not yet looked at, with a suggestion ready, or handed in again. */
const WAITING: readonly MarkingStatus[] = ['awaiting', 'ai_ready', 'resubmitted'];

const IN_FILTER: Readonly<Record<QueueFilter, (status: MarkingStatus) => boolean>> = {
  all: () => true,
  awaiting: (s) => WAITING.includes(s),
  ai_ready: (s) => s === 'ai_ready',
  marked: (s) => MARKED.includes(s),
  returned: (s) => s === 'returned',
  resubmitted: (s) => s === 'resubmitted',
  follow_up: (s) => s === 'follow_up',
  missing: (s) => s === 'missing',
};

/** Nothing handed in: not yet owed, or missing. */
const NOT_IN: readonly MarkingStatus[] = ['missing', 'not_handed_in'];

const STATUS: Readonly<Record<MarkingStatus, { readonly label: string; readonly tone: Tone }>> = {
  assessed: { label: 'Assessed', tone: 'good' },
  follow_up: { label: 'Follow-up due', tone: 'bad' },
  ai_ready: { label: 'AI review ready', tone: 'info' },
  resubmitted: { label: 'Resubmitted', tone: 'info' },
  awaiting: { label: 'Awaiting marking', tone: 'quiet' },
  returned: { label: 'Returned for improvement', tone: 'warning' },
  missing: { label: 'Missing', tone: 'bad' },
  not_handed_in: { label: 'Not handed in', tone: 'quiet' },
};

export function statusOf(status: MarkingStatus): { readonly label: string; readonly tone: Tone } {
  return STATUS[status];
}

export interface ClassCounts {
  readonly learners: number;
  readonly submitted: number;
  readonly marked: number;
  readonly awaiting: number;
  readonly missing: number;
  /** Marked work as a share of what was handed in, to the nearest whole. */
  readonly percent: number;
}

export function countsOf(rows: readonly QueueRow[]): ClassCounts {
  const count = (among: readonly MarkingStatus[]) => rows.filter((r) => among.includes(r.status)).length;
  const missing = count(['missing']);
  const submitted = rows.length - count(NOT_IN);
  const marked = count(MARKED);
  return { learners: rows.length, submitted, marked, awaiting: count(WAITING), missing, percent: submitted ? Math.round((marked / submitted) * 100) : 0 };
}

export function filterQueue(rows: readonly QueueRow[], filter: QueueFilter, search: string): readonly QueueRow[] {
  const words = search.trim().toLowerCase();
  return rows.filter((r) => IN_FILTER[filter](r.status) && (!words || r.name.toLowerCase().includes(words)));
}

export const QUEUE_PAGE = 10;

export function pagesOf(rows: readonly unknown[]): number {
  return Math.max(1, Math.ceil(rows.length / QUEUE_PAGE));
}

/** One page of the queue. A page past either end is the nearest page there is. */
export function pageOf<T>(rows: readonly T[], page: number): readonly T[] {
  const at = Math.min(Math.max(1, page), pagesOf(rows));
  return rows.slice((at - 1) * QUEUE_PAGE, at * QUEUE_PAGE);
}

/** The marks given, added up; null while any criterion has none. */
export function totalOf(marks: readonly (number | null)[]): number | null {
  if (marks.length === 0 || marks.some((m) => m === null)) return null;
  return marks.reduce<number>((sum, m) => sum + (m ?? 0), 0);
}

export function percentOf(marks: number | null, max: number): number | null {
  if (marks === null || max <= 0) return null;
  return Math.round((marks / max) * 100);
}

/** Maple's formative levels, the lowest first. */
export type Level = 'further_practice' | 'developing' | 'demonstrating';

export const LEVELS: readonly { readonly key: Level; readonly label: string; readonly short: string }[] = [
  { key: 'further_practice', label: 'Further practice', short: 'Further practice' },
  { key: 'developing', label: 'Developing', short: 'Developing' },
  { key: 'demonstrating', label: 'Demonstrating competency', short: 'Demonstrating' },
];

export function levelLabel(level: Level | null): string {
  return LEVELS.find((l) => l.key === level)?.label ?? 'Not assessed';
}

export interface MarkedCriterion {
  readonly name: string;
  readonly max: number;
  readonly marks: number | null;
  /** The level the teacher gave on this criterion; null until they choose one. */
  readonly level: Level | null;
  /** The curriculum outcome the criterion assesses, in the curriculum's words; '' where it assesses none. */
  readonly outcome: string;
}

/**
 * Work is marked once every criterion has its marks and its level. Edwin's design: "The teacher should assess each
 * applicable outcome against its verified curriculum criteria"; the level is the teacher's and is never worked out
 * from the marks.
 */
export function canAssess(a: { readonly marks: readonly (number | null)[]; readonly levels: readonly (Level | null)[] }): boolean {
  return totalOf(a.marks) !== null && a.levels.length === a.marks.length && a.levels.every((l) => l !== null);
}

/** Whether a correction changes the level on any criterion. `levels` runs in the criteria's order. */
export function levelsChanged(original: readonly MarkedCriterion[], levels: readonly (Level | null)[]): boolean {
  return original.some((c, i) => (levels[i] ?? null) !== c.level);
}

export interface CorrectionPreview {
  readonly rows: readonly { readonly name: string; readonly max: number; readonly original: number | null; readonly corrected: number | null; readonly difference: number }[];
  readonly original: { readonly marks: number | null; readonly percent: number | null };
  readonly revised: { readonly marks: number | null; readonly percent: number | null };
  readonly max: number;
  /** The change in percentage points. */
  readonly points: number;
  readonly changed: boolean;
}

/** What a correction changes, criterion by criterion and in total. `corrected` runs in the criteria's order. */
export function correctionOf(original: readonly Pick<MarkedCriterion, 'name' | 'max' | 'marks'>[], corrected: readonly (number | null)[]): CorrectionPreview {
  const rows = original.map((c, i) => {
    const now = corrected[i] ?? null;
    return { name: c.name, max: c.max, original: c.marks, corrected: now, difference: (now ?? 0) - (c.marks ?? 0) };
  });
  const max = original.reduce((sum, c) => sum + c.max, 0);
  const before = totalOf(original.map((c) => c.marks));
  const after = totalOf(rows.map((r) => r.corrected));
  const was = percentOf(before, max);
  const is = percentOf(after, max);
  return {
    rows,
    original: { marks: before, percent: was },
    revised: { marks: after, percent: is },
    max,
    points: (is ?? 0) - (was ?? 0),
    changed: rows.some((r) => r.corrected !== r.original),
  };
}

/** Edwin's rule: "Require an explanation for every correction." A correction also names its reason and changes a mark or a level. */
export function canConfirmCorrection(c: { readonly reason: string; readonly explanation: string; readonly changed: boolean }): boolean {
  return c.changed && c.reason.trim() !== '' && c.explanation.trim() !== '';
}

/** The reasons a correction may give, as the design lists them. */
export const CORRECTION_REASONS: readonly string[] = [
  'Marking error',
  'Incorrect calculation of total marks',
  'Valid alternative solution overlooked',
  'Incorrect rubric interpretation',
  'Missing evidence subsequently verified',
  'Moderation adjustment',
  'Incorrect competency level',
  'Other',
];

/** The records a correction recalculates, shown before it is confirmed. */
export const AFFECTED_RECORDS: readonly string[] = [
  'Student gradebook',
  'Subject performance',
  'Term assessment totals',
  'Competency evidence',
  'Skill Tree',
  'Python learning analytics',
  'Personalised recommendations',
  'Existing follow-up activities',
  'Learner progress report',
  'Parent progress report',
];

/** A signed difference in marks: "+1", "−1", or a dash for none. */
export function signed(n: number, unit = ''): string {
  if (n === 0) return '—';
  return `${n > 0 ? '+' : '−'}${Math.abs(n)}${unit}`;
}

/** The change between two percentages, in percentage points. */
export function changeOf(original: number, followUp: number): string {
  return signed(followUp - original, ' pp');
}

/** `overdue` is a follow-up whose window closed with nothing handed in. It is not a failed assessment. */
export type FollowUpStatus = 'scheduled' | 'upcoming' | 'in_progress' | 'submitted' | 'completed' | 'assessed' | 'overdue' | 'cancelled';

export const FOLLOW_UP_STATUS: Readonly<Record<FollowUpStatus, string>> = {
  scheduled: 'Scheduled',
  upcoming: 'Upcoming',
  in_progress: 'In progress',
  submitted: 'Submitted',
  completed: 'Completed',
  assessed: 'Assessed',
  overdue: 'Overdue',
  cancelled: 'Cancelled',
};

const CANCEL_RULES: Readonly<Record<FollowUpStatus, { readonly can: boolean; readonly says: string }>> = {
  scheduled: { can: true, says: 'Cancel outstanding activity' },
  upcoming: { can: true, says: 'Cancel outstanding activity' },
  in_progress: { can: true, says: 'Cancel requirement and preserve learner work' },
  submitted: { can: false, says: 'Preserve submission and route for review' },
  completed: { can: false, says: 'Retain historical record' },
  assessed: { can: false, says: 'Correct or amend through assessment procedures' },
  overdue: { can: true, says: 'Cancel outstanding activity' },
  cancelled: { can: false, says: 'Read-only history with option to create a replacement' },
};

/** What cancelling a follow-up does at each state. A cancelled follow-up is never counted as a failed assessment. */
export function cancelRule(status: FollowUpStatus): { readonly can: boolean; readonly says: string } {
  return CANCEL_RULES[status];
}

export const CANCEL_REASONS: readonly string[] = [
  'Competency already demonstrated',
  'Original assessment corrected',
  'Duplicate intervention',
  'Incorrect resource assigned',
  'Alternative intervention selected',
  'Learner transferred',
  'Scheduling conflict',
  'Teacher decision',
  'Other',
];

/** The kinds of follow-up a teacher may set, with what each is for. */
export const FOLLOW_UP_KINDS: readonly { readonly kind: string; readonly purpose: string }[] = [
  { kind: 'Video lesson', purpose: 'Revisit a difficult concept' },
  { kind: 'Recorded lesson', purpose: 'Review previous teaching' },
  { kind: 'Book or textbook', purpose: 'Strengthen theoretical understanding' },
  { kind: 'Exercise', purpose: 'Practise a specific procedure' },
  { kind: 'Assignment', purpose: 'Demonstrate understanding' },
  { kind: 'Past paper', purpose: 'Improve examination readiness' },
  { kind: 'Practical', purpose: 'Demonstrate application' },
  { kind: 'Study Squad', purpose: 'Discuss and compare approaches' },
  { kind: 'Individual tutoring', purpose: 'Receive targeted teacher support' },
  { kind: 'Oral assessment', purpose: 'Explain reasoning independently' },
  { kind: 'Independent reassessment', purpose: 'Verify improvement' },
  { kind: 'Retention assessment', purpose: 'Verify sustained understanding' },
  { kind: 'Real-life challenge', purpose: 'Apply learning in an unfamiliar situation' },
];

/** Kinds that are a session or an assessment with its own time, not study the learner fits into their week. */
const TIMETABLED: readonly string[] = ['Study Squad', 'Individual tutoring', 'Oral assessment', 'Independent reassessment', 'Retention assessment'];

/** The minutes of study and practice a plan asks of the learner on their own. Sessions and assessments are timetabled apart. */
export function workloadOf(resources: readonly { readonly kind: string; readonly minutes: number }[]): number {
  return resources.filter((r) => !TIMETABLED.includes(r.kind)).reduce((sum, r) => sum + r.minutes, 0);
}

/** Who and what a new follow-up tells, in the design's order; the first four are on to begin with. */
export const FOLLOW_UP_NOTICES: readonly { readonly key: string; readonly label: string; readonly on: boolean }[] = [
  { key: 'learner', label: 'Notify learner', on: true },
  { key: 'calendar', label: 'Add to learner’s calendar', on: true },
  { key: 'plan', label: 'Add to personalised learning plan', on: true },
  { key: 'queue', label: 'Add to teacher’s follow-up queue', on: true },
  { key: 'parent', label: 'Notify authorised parent or guardian', on: false },
  { key: 'squad', label: 'Schedule Study Squad session', on: false },
];

export interface FollowUp {
  readonly id: string;
  readonly title: string;
  readonly kind: string;
  /** The day it is due, as a date (2026-12-29). */
  readonly due: string;
  readonly status: FollowUpStatus;
  /** On real data, the resource of the plan this row was set from. */
  readonly resource?: string;
}

/** A line of the learner's working the teacher may mark: highlighted, ticked or crossed, and commented on. */
export interface WorkingLine {
  readonly id: string;
  /** Shown above the line where it opens a part of the working (the task it answers); '' on the lines after it. */
  readonly heading: string;
  /** Names the line to a screen reader and on its comment box. */
  readonly label: string;
  readonly text: string;
  readonly highlighted: boolean;
  readonly mark: 'tick' | 'cross' | null;
  readonly comments: readonly string[];
}

export interface SubmissionView {
  readonly attempt: number;
  readonly understanding: { readonly question: string; readonly answer: string };
  readonly plan: { readonly strategy: string; readonly why: string; readonly steps: readonly string[]; readonly prediction: string; readonly changes: number; readonly conclusion: string };
  readonly working: {
    readonly table: { readonly columns: readonly string[]; readonly rows: readonly (readonly string[])[] } | null;
    readonly lines: readonly WorkingLine[];
    readonly notebook: string;
  };
  readonly reflection: { readonly prompt: string; readonly answer: string; readonly assumptions: string };
  readonly partTwo: { readonly change: string; readonly answers: readonly { readonly prompt: string; readonly answer: string }[] } | null;
  readonly evidence: readonly { readonly id: string; readonly kind: 'image' | 'doc'; readonly title: string; readonly meta: string; /** Where it opens on the Go API; '' for a sample, which does not. */ readonly path: string }[];
}

export interface AssessmentView {
  readonly version: number;
  readonly released: boolean;
  /** The marks began as a suggestion the teacher reviewed. Suggestions are for teachers only. */
  readonly aiReviewed: boolean;
  readonly criteria: readonly (MarkedCriterion & { readonly suggested: number | null })[];
  readonly feedback: string;
  readonly assessedBy: string;
  readonly observations: { readonly strengths: readonly string[]; readonly difficulties: readonly string[]; readonly interventions: readonly string[]; /** What the suggestion could not judge, for the teacher to look at. The sample has none. */ readonly checks?: readonly string[] } | null;
  /** On real data, the records a correction of this assessment recalculates today. The sample lists the design's ten. */
  readonly affected?: readonly string[];
}

export interface IndependenceView {
  readonly level: string;
  /** Counts of what was seen, each on its own. Edwin's rule: no single independence percentage. */
  readonly measures: readonly { readonly label: string; readonly short: string; readonly done: number; readonly of: number; readonly unit: string; readonly onCard: boolean }[];
  readonly retention: string;
  readonly latestSupport: string;
  readonly dimensions: readonly { readonly name: string; readonly asks: string; readonly evidence: string }[];
  readonly history: readonly { readonly activity: string; readonly support: string; readonly result: string }[];
  /** The outcome the measures are about, on real data: the one the work was assessed lowest on. Left out by the sample. */
  readonly outcome?: string;
  /** What a measure with nothing to count says, on real data. The sample's measures all have counts. */
  readonly none?: string;
}

export const NO_EVIDENCE = 'No evidence yet';

/** A measure in words: its count, or that there is nothing to count yet. */
export const countOf = (m: IndependenceView['measures'][number], none: string = NO_EVIDENCE): string => (m.of > 0 ? `${m.done} of ${m.of} ${m.unit}` : none);

/** The eight dimensions of independence and what Maple evaluates in each (Edwin's design of 24 December 2026, section 8). */
export const INDEPENDENCE_DIMENSIONS: readonly { readonly name: string; readonly asks: string }[] = [
  { name: 'Task comprehension', asks: 'Can the learner interpret a task independently?' },
  { name: 'Strategy selection', asks: 'Can the learner choose an appropriate approach?' },
  { name: 'Execution', asks: 'Can the learner complete the procedure?' },
  { name: 'Error detection', asks: 'Can the learner identify mistakes?' },
  { name: 'Self-correction', asks: 'Can the learner correct mistakes?' },
  { name: 'Adaptability', asks: 'Can the learner change an ineffective strategy?' },
  { name: 'Knowledge transfer', asks: 'Can the learner apply knowledge in a new context?' },
  { name: 'Retention', asks: 'Can the learner demonstrate learning after a delay?' },
];

export interface FollowUpPlanView {
  readonly gap: { readonly subtopic: string; readonly competency: string; readonly difficulty: string; readonly intervention: string };
  readonly resources: readonly { readonly id: string; readonly title: string; readonly kind: string; readonly minutes: number; readonly why: string }[];
  readonly schedule: PlanDays;
  readonly criteria: readonly string[];
  readonly toLearner: string;
  readonly toParent: string;
  /**
   * What the drawer opens with on real data: the draft the server keeps, or a plan with nothing chosen yet.
   * Left out by the sample, whose proposed plan opens with every resource ticked.
   */
  readonly kept?: FollowUpInput | null;
}

/** What the AI recommendation card says of assessed work: what it shows, and what to set next. */
export interface RecommendationView {
  readonly gap: string;
  readonly level: string;
  readonly difficulty: string;
  /** The criteria that lost marks, the largest share first; empty where none did. */
  readonly lost: string;
  readonly intervention: string;
  readonly resources: FollowUpPlanView['resources'];
}

/** How many things the card recommends, each of another kind, so study is followed by practice. */
const RECOMMENDED = 3;
const NOT_KNOWN = '–';

const inWords = (list: readonly string[]): string => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`);

/**
 * What to do next for assessed work, from the marks and levels its teacher gave and what fits the gap; null where
 * the work is not assessed or shows no gap. What is already set for the learner, or done, is not recommended again.
 * Nothing here is written by an outside assistant.
 */
export function recommendationOf(plan: FollowUpPlanView | null, assessment: AssessmentView | null, followUps: readonly FollowUp[]): RecommendationView | null {
  if (!plan || !assessment?.released) return null;
  const share = (c: MarkedCriterion): number => (c.marks ?? 0) / c.max;
  const lost = assessment.criteria.filter((c) => c.marks !== null && c.marks < c.max).sort((a, b) => share(a) - share(b));
  if (lost.length === 0 && assessment.criteria.every((c) => c.level === 'demonstrating')) return null;
  const set = followUps.filter((f) => f.status !== 'cancelled').map((f) => f.resource);
  const open = plan.resources.filter((r) => !set.includes(r.id));
  return {
    gap: plan.gap.subtopic,
    level: plan.gap.competency === NOT_KNOWN ? '' : plan.gap.competency,
    difficulty: plan.gap.difficulty === NOT_KNOWN ? '' : plan.gap.difficulty,
    lost: inWords(lost.map((c) => `${c.name} (${c.marks}/${c.max})`)),
    intervention: plan.gap.intervention,
    resources: open.filter((r, i, all) => all.findIndex((x) => x.kind === r.kind) === i).slice(0, RECOMMENDED),
  };
}

/** A plan's four days as dates (2026-12-26); a day not given is empty. */
export interface PlanDays {
  readonly start: string;
  readonly deadline: string;
  readonly reassessment: string;
  readonly retention: string;
}

/** The kind an unseen task for independent reassessment is listed under. */
export const REASSESSMENT_KIND = 'Independent reassessment';

/**
 * What is wrong with a plan's days, or nothing. The start and the deadline are always given; the reassessment day
 * belongs to an independent reassessment and is given exactly when one is chosen; the retention review may wait.
 */
export function planDaysProblem(days: PlanDays, reassesses: boolean): string {
  if (days.start === '' || days.deadline === '') return 'Give the start date and the completion deadline.';
  if (reassesses && days.reassessment === '') return 'Give the reassessment date for the independent reassessment.';
  if (!reassesses && days.reassessment !== '') return 'A reassessment date needs an independent reassessment among the resources: choose one, or clear the date.';
  const given = [days.start, days.deadline, days.reassessment, days.retention].filter((d) => d !== '');
  return given.every((d, i) => i === 0 || given[i - 1] <= d) ? '' : 'The dates must run in order: start, deadline, reassessment, retention review.';
}

export interface ImprovementView {
  readonly rows: readonly { readonly name: string; readonly original: number; readonly followUp: number }[];
  readonly overall: { readonly original: number; readonly followUp: number };
  /** The intervention summary; empty where nothing has written one, and then it is not drawn. */
  readonly summary: string;
  /** On real data, the support each piece of work was done with, in place of the sample's note. */
  readonly conditions?: string;
}

/** What a teacher may decide from the improvement results, as the design lists them. */
export const TEACHER_DECISIONS: readonly string[] = ['Confirm proficiency', 'Schedule retention assessment', 'Continue intervention', 'Assign advanced activity', 'Schedule individual support', 'Request further evidence'];

export interface HistoryEvent {
  readonly date: string;
  readonly event: string;
  readonly by: string;
}

/** The learner whose work is open, with everything the middle and right columns show. */
export interface LearnerWork {
  readonly row: QueueRow;
  readonly submission: SubmissionView | null;
  readonly assessment: AssessmentView | null;
  readonly competencies: readonly { readonly outcome: string; readonly level: string }[];
  readonly skills: readonly { readonly skill: string; readonly evidence: string }[];
  readonly independence: IndependenceView | null;
  readonly followUps: readonly FollowUp[];
  readonly plan: FollowUpPlanView | null;
  readonly improvement: ImprovementView | null;
  /** What the teacher decided from the improvement results; empty until they do. */
  readonly decision: string;
  readonly history: readonly HistoryEvent[];
}

export interface MarkingView {
  readonly id: string;
  readonly title: string;
  readonly classLabel: string;
  readonly subject: string;
  readonly topic: string;
  readonly kind: string;
  readonly marks: number;
  readonly mode: string;
  readonly guidance: string;
  readonly art: Picture | null;
  readonly guide: readonly { readonly name: string; readonly marks: number; readonly look: string; readonly outcome: string }[];
  readonly queue: readonly QueueRow[];
  /** The work that is open; null while none is chosen or it is loading. */
  readonly open: LearnerWork | null;
}

export interface CorrectionInput {
  readonly reason: string;
  readonly explanation: string;
  /** The corrected marks, in the criteria's order. */
  readonly marks: readonly number[];
  /** The level on each criterion after the correction, in the criteria's order. */
  readonly levels: readonly Level[];
}

export interface AssessInput {
  /** A mark for every criterion, in the criteria's order. */
  readonly marks: readonly number[];
  /** The level the teacher gives on every criterion, in the criteria's order. */
  readonly levels: readonly Level[];
  readonly feedback: string;
  /** Released to the learner as assessed, or sent back to be improved. */
  readonly outcome: 'assessed' | 'returned';
  /** The teacher set the suggestion aside and marked the work themselves. */
  readonly rejected?: boolean;
}

export interface FollowUpInput {
  readonly intervention: string;
  readonly kinds: readonly string[];
  readonly priority: string;
  readonly resources: readonly string[];
  readonly start: string;
  readonly deadline: string;
  readonly reassessment: string;
  readonly retention: string;
  readonly compulsory: boolean;
  readonly criteria: readonly string[];
  readonly toLearner: string;
  readonly toParent: string;
  readonly notify: readonly string[];
}

export interface CancelInput {
  readonly reason: string;
  /** Cancel this one activity, or everything of the plan still outstanding. */
  readonly scope: 'one' | 'plan';
}

export type LineTool = 'highlight' | 'pen' | 'comment';

/** What the page's controls do. A control whose action is null is not drawn: nothing supplies it yet. */
export interface MarkingActions {
  readonly open: (learner: string) => void;
  readonly highlight: (line: string) => Promise<void> | void;
  readonly mark: (line: string) => Promise<void> | void;
  readonly comment: (line: string, text: string) => Promise<void>;
  readonly assess: (input: AssessInput) => Promise<void>;
  readonly correct: (input: CorrectionInput) => Promise<void>;
  readonly schedule: (input: FollowUpInput) => Promise<void>;
  /** Keeps the plan as a draft where the work is kept, reaching nobody. Null where the page itself keeps it. */
  readonly saveDraft: ((input: FollowUpInput) => Promise<void>) | null;
  readonly reschedule: (followUp: string, due: string) => Promise<void>;
  readonly cancel: (followUp: string, input: CancelInput) => Promise<void>;
  readonly exportResults: (() => void | Promise<void>) | null;
  /** How the class did on the work, question by question; the real app only. */
  readonly openResults?: (() => void) | null;
  /** A first draft of the feedback, for the teacher to rewrite. Teachers only; null where no assistant is set up. */
  readonly draftFeedback: (() => Promise<string>) | null;
  /** What the teacher decides once a reassessment is in. */
  readonly decide: ((decision: string) => Promise<void>) | null;
}

/** The next mark the pen leaves on a line: a tick, then a cross, then none. */
export function nextMark(mark: WorkingLine['mark']): WorkingLine['mark'] {
  if (mark === null) return 'tick';
  return mark === 'tick' ? 'cross' : null;
}

/** The learner's plan as the teacher reads it: the strategy chosen and why, each step, and what they expected to find. */
export function planText({ strategy, why, steps, prediction }: SubmissionView['plan']): string {
  const listed = steps.filter((s) => s.trim()).map((s, i) => `${i + 1}. ${s.trim()}`);
  return [strategy && `Strategy chosen: ${strategy}`, why, listed.join('\n'), prediction && `Expected answer: ${prediction}`].filter(Boolean).join('\n');
}

const LINE_TOOL_DOES: Readonly<Record<LineTool, string>> = {
  highlight: 'highlight it',
  pen: 'tick it, cross it or clear the mark',
  comment: 'comment on it',
};

/** What a line of the working says aloud: its words, what the teacher has put on it, and what a press does now. */
export function lineName(line: Pick<WorkingLine, 'text' | 'highlighted' | 'mark' | 'comments'>, tool: LineTool): string {
  const count = line.comments.length;
  return [
    line.text.replace(/\.$/, ''),
    line.highlighted ? 'Highlighted' : '',
    line.mark === 'tick' ? 'Marked correct' : line.mark === 'cross' ? 'Marked as an error' : '',
    count > 0 ? `${count} ${count === 1 ? 'comment' : 'comments'}` : '',
    `Press to ${tool === 'highlight' && line.highlighted ? 'take the highlight off' : LINE_TOOL_DOES[tool]}`,
  ]
    .filter(Boolean)
    .join('. ');
}
