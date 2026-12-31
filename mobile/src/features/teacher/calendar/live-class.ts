/** A live class on the teacher's calendar: its hours in words, whether it can still change, and what a new one needs. Pure. */
import { momentIso } from '@/features/teacher/squads/squad-sessions';
import { designClock } from '@/lib/format/dates';
import { type CalendarSlot, suggestFreeSlots } from '@/lib/teacher-calendar';

/** The live class an event is, as the calendar's API gives it. */
export interface LiveClass {
  readonly session: number;
  readonly title: string;
  readonly className: string;
  /** Learners in the class, who are told when it changes. */
  readonly learners: number;
}

/** One of the teacher's classes, for which a live class can be planned. */
export interface TeacherClass {
  readonly id: number;
  readonly name: string;
  readonly learners: number;
}

export const REASON_MAX = 300;
const FIRST_HOUR = 6;
const LAST_HOUR = 21;
const USUAL_HOUR = 11;
const MINUTE_MS = 60_000;
const ANY_DAY = '2026-01-01';

export const countLearners = (n: number): string => `${n} ${n === 1 ? 'learner' : 'learners'}`;

/** "4:00 to 5:00 PM", or "11:30 AM to 12:30 PM". */
export function rangeLabel(time: string, minutes: number): string {
  const from = momentIso({ day: ANY_DAY, time });
  const starts = designClock(from);
  const ends = designClock(new Date(Date.parse(from) + minutes * MINUTE_MS).toISOString());
  return `${starts.slice(-2) === ends.slice(-2) ? starts.slice(0, -3) : starts} to ${ends}`;
}

/** The half hours of a day, and the class's present time where it is none of them, each with the class's own length. */
export function startTimes(now: string, minutes: number): readonly { readonly key: string; readonly label: string }[] {
  const halves = Array.from({ length: (LAST_HOUR - FIRST_HOUR) * 2 + 1 }, (_, i) => `${String(FIRST_HOUR + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 === 0 ? '00' : '30'}`);
  return [...new Set([...halves, now])].toSorted().map((time) => ({ key: time, label: rangeLabel(time, minutes) }));
}

export const stillToCome = (startsAt: string, now: Date): boolean => Date.parse(startsAt) > now.getTime();

export function classState(startsAt: string, minutes: number, now: Date): 'Planned' | 'On now' | 'Over' {
  if (stillToCome(startsAt, now)) return 'Planned';
  return Date.parse(startsAt) + minutes * MINUTE_MS > now.getTime() ? 'On now' : 'Over';
}

/** Where a new session starts until the teacher chooses: the first free hour still to come, on the day pressed if it has one. */
export function firstFreeStart(events: readonly CalendarSlot[], days: readonly string[], day: number, earliest: { day: number; hour: number } | undefined): { day: number; start: number } {
  const [first] = earliest ? suggestFreeSlots(events, days, day, 1, 1, earliest) : [];
  return first ? { day: first.day, start: first.start } : { day, start: USUAL_HOUR };
}

export interface ClassPlan {
  readonly classId: number | null;
  readonly title: string;
  readonly startsAt: string;
  readonly link: string;
}

/** What a new live class still needs; '' when nothing. */
export function planProblem(p: ClassPlan, now: Date): string {
  if (!p.title.trim()) return 'Enter a session title first.';
  if (p.classId === null) return 'Choose the class it is for.';
  if (!stillToCome(p.startsAt, now)) return 'Choose a time that is still to come.';
  if (!p.link.trim()) return 'Paste the link of your Google Meet, Zoom or Microsoft Teams meeting.';
  return '';
}

/** The server's word for a time at which some of the class have something else. */
const LEARNERS_BUSY = 'learners_busy';
export const learnersBusy = (e: unknown): boolean => (e as { code?: string } | null)?.code === LEARNERS_BUSY;
export const saysWhy = (e: unknown, fallback: string): string => (e instanceof Error ? e.message : fallback);
