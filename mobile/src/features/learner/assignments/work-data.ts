/**
 * The learner's Assignments list (GET /api/v1/learner/work/) in the shape its design draws: each piece of work with
 * its class, subject and topic, then when it is due, when it was handed in or when it was marked.
 */
import type { components } from '@/lib/api/schema';
import { schoolDay, shortDate, timeOfDay } from '@/lib/format/dates';

export type ApiWork = components['schemas']['LearnerWork'];
export type WorkState = ApiWork['state'];

/** One row of the design's list. */
export interface WorkRow {
  readonly id: string;
  readonly title: string;
  /** Class level, subject and topic: "S3 · Mathematics · Quadratic Equations". */
  readonly subject: string;
  /** assignment, quiz (a topic check), test, exam or exercise. */
  readonly kind: string;
  /** When: "Fri · 16:00", "Fri 18 Dec · 23:59" past this week, "Tomorrow · 08:00", "Submitted Mon", "Marked last week". */
  readonly due: string;
  readonly state: WorkState;
  readonly max: number;
  readonly score?: number;
  /** The steps ticked in the work's own checklist, and how many it has (0 until the learner opens it). */
  readonly stepsDone: number;
  readonly stepsTotal: number;
}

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

/** Work still open, due or kept as a draft: "Today · 23:59", "Fri · 16:00" within the week, then with its date. */
function dueWhen(due: string | null, now: Date): string {
  if (!due) return 'No due date';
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
      return dueWhen(w.due_at, now);
  }
}

export function workFromApi(rows: readonly ApiWork[], now: Date = new Date()): WorkRow[] {
  return rows.map((w) => ({
    id: String(w.id),
    title: w.title,
    subject: [w.level, w.subject, w.topic].filter(Boolean).join(' · '),
    kind: w.kind,
    due: when(w, now),
    state: w.state,
    max: w.max_score,
    stepsDone: w.steps_done,
    stepsTotal: w.steps_total,
    ...(w.state === 'graded' && w.score !== null ? { score: w.score } : {}),
  }));
}
