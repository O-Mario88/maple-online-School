/**
 * The learner's Assignments list (GET /api/v1/learner/work/) in the shape its design draws: each piece of work with
 * its class, subject and topic, then when it is due, when it was handed in or when it was marked.
 */
import type { components } from '@/lib/api/schema';
import type { WorkItem } from '@/lib/learning/work';
import { schoolDay, shortDate, timeOfDay } from '@/lib/format/dates';

export type ApiWork = components['schemas']['LearnerWork'];
export type WorkState = ApiWork['state'];

/** One row of the design's list. */
export interface WorkRow {
  readonly id: string;
  readonly title: string;
  /** Class level, subject and topic: "S3 · Mathematics · Quadratic Equations". */
  readonly subject: string;
  /** assignment, quiz (a topic check), test, exam, exercise, activity, practical, project or reading. */
  readonly kind: string;
  /** Where work that isn't an assignment opens; an assignment has its own page. */
  readonly link?: string;
  /** When: "Fri · 16:00", "Fri 18 Dec · 23:59" past this week, "Tomorrow · 08:00", "Was due Mon 14 Dec · 23:59", "Submitted Mon", "Marked last week". */
  readonly due: string;
  readonly state: WorkState;
  /** Past its time and nothing late is taken, so it can't be handed in any more. */
  readonly closed?: true;
  readonly max: number;
  readonly score?: number;
  /** The steps ticked in the work's own checklist, and how many it has (0 until the learner opens it). */
  readonly stepsDone: number;
  readonly stepsTotal: number;
}

/** What stands before the time work opens, where a due time has nothing. */
export const OPENS = 'Opens ';

const DAY_MS = 24 * 60 * 60 * 1000;
/** A day within this many days is named by its weekday. */
const WEEKDAY_SPAN = 6;
/** Up to this many days ago reads "last week". */
const LAST_WEEK_SPAN = 13;

/** Whole days from today to d, on the school's calendar (negative in the past). */
function daysFrom(d: string, now: Date): number {
  return Math.round((Date.parse(schoolDay(d)) - Date.parse(schoolDay(now))) / DAY_MS);
}

const weekday = (d: string, now: Date) => shortDate(d, now).split(' ')[0];
const dayMonth = (d: string, now: Date) => shortDate(d, now).split(' ').slice(1).join(' ');

/** What stands before a time already past. */
export const WAS_DUE = 'Was due ';

/** Work still open, due or kept as a draft: "Today · 23:59", "Fri · 16:00" within the week, then with its date. */
function dueWhen(due: string | null, now: Date): string {
  if (!due) return 'No due date';
  if (Date.parse(due) < now.getTime()) return `${WAS_DUE}${daysFrom(due, now) === 0 ? 'today' : shortDate(due, now)} · ${timeOfDay(due)}`;
  const days = daysFrom(due, now);
  const thisWeek = days > 1 && days <= WEEKDAY_SPAN ? weekday(due, now) : shortDate(due, now);
  const day = days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : thisWeek;
  return `${day} · ${timeOfDay(due)}`;
}

/** "Submitted today", "Marked yesterday", "Submitted Mon", "Marked last week", "Marked 21 Nov". */
function pastWhen(verb: string, at: string | null, now: Date): string {
  if (!at) return verb;
  const ago = -daysFrom(at, now);
  if (ago <= 0) return `${verb} today`;
  if (ago === 1) return `${verb} yesterday`;
  if (ago <= WEEKDAY_SPAN) return `${verb} ${weekday(at, now)}`;
  if (ago <= LAST_WEEK_SPAN) return `${verb} last week`;
  return `${verb} ${dayMonth(at, now)}`;
}

function when(w: ApiWork, now: Date): string {
  switch (w.state) {
    case 'submitted':
      return pastWhen('Submitted', w.submitted_at, now);
    case 'graded':
      return pastWhen('Marked', w.marked_at ?? w.submitted_at, now);
    default:
      // A set past paper can't be started before it opens.
      return w.opens_at && Date.parse(w.opens_at) > now.getTime() ? `${OPENS}${dueWhen(w.opens_at, now).replace(/^(Today|Tomorrow)/, (d) => d.toLowerCase())}` : dueWhen(w.due_at, now);
  }
}

const HOME_STATE: Record<WorkState, WorkItem['state']> = { due: 'todo', draft: 'todo', submitted: 'submitted', graded: 'graded' };

/** The list as the learner's home counts it and shows its first few: a draft is still to do, closed work no longer is. */
export function homeWork(rows: readonly ApiWork[]): WorkItem[] {
  return rows.filter((w) => !w.closed).map((w) => ({
    assessmentId: w.id,
    title: w.title,
    state: HOME_STATE[w.state],
    maxScore: String(w.max_score),
    dueAt: w.due_at,
    ...(w.link ? { link: w.link } : {}),
  }));
}

export function workFromApi(rows: readonly ApiWork[], now: Date = new Date()): WorkRow[] {
  return rows.map((w) => ({
    // Only an assignment goes by its number: reading has none, and an activity's is another kind of number.
    id: w.link || String(w.id),
    title: w.title,
    subject: [w.level, w.subject, w.topic].filter(Boolean).join(' · '),
    kind: w.kind,
    due: when(w, now),
    state: w.state,
    max: w.max_score,
    stepsDone: w.steps_done,
    stepsTotal: w.steps_total,
    ...(w.closed ? { closed: true as const } : {}),
    ...(w.link ? { link: w.link } : {}),
    ...(w.state === 'graded' && w.score !== null ? { score: w.score } : {}),
  }));
}
