/**
 * Rules behind My Plan's Goals & Milestones, Study Schedule and Recommendations tabs: goal
 * statuses, weeks to go, subject focus, study time per day and week, the week shown, and the
 * calendar file the schedule exports to.
 */

import { NOT_ASSESSED } from './plan';

export type GoalStatus = 'Completed' | 'In progress' | 'Not started';

export const goalStatus = (g: { done: boolean; progress: number }): GoalStatus =>
  g.done ? 'Completed' : g.progress > 0 ? 'In progress' : 'Not started';

export function goalCounts(goals: readonly { done: boolean; progress: number }[]) {
  const by = (s: GoalStatus) => goals.filter((g) => goalStatus(g) === s).length;
  return { completed: by('Completed'), inProgress: by('In progress'), notStarted: by('Not started') };
}

export const weeksToGo = (endWeek: number, week: number) => Math.max(0, endWeek - week);

/** Below this a subject needs attention; below the next, it can improve further. */
const ATTENTION = 0.6;
const IMPROVE = 0.7;
export const focusLabel = (at: number | null) =>
  at === null ? NOT_ASSESSED : at < ATTENTION ? 'Needs Attention' : at < IMPROVE ? 'Improve Further' : 'Keep Building';

export interface Session {
  day: string;
  /** "HH:MM", 24-hour. */
  start: string;
  end: string;
  subject: string;
  topic: string;
  kind: 'study' | 'break';
}

/** A day of a teacher's follow-up plan: work due by it, or a check that opens on it. It has no time of day. */
export interface DueDay extends Omit<Session, 'kind'> {
  kind: 'due';
  start: '';
  end: '';
  /** Where the plan's work is. */
  link: string;
  opens: boolean;
}

/**
 * What a week shows: the learner's own sessions, which the plan keeps, and what it never does, their lessons at school
 * and the days their teacher's follow-up plans set.
 */
export type WeekItem = Session | (Omit<Session, 'kind'> & { kind: 'lesson' }) | DueDay;

const minutes = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};
export const sessionMinutes = (s: Exclude<WeekItem, DueDay>) => minutes(s.end) - minutes(s.start);

/** Study minutes on a day (breaks don't count). */
export const dayTotal = (sessions: readonly WeekItem[], day: string) =>
  sessions.reduce((n, s) => n + (s.day === day && s.kind === 'study' ? sessionMinutes(s) : 0), 0);

export function formatMinutes(total: number): string {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
}

/** What a day holds in a word or two: its study time, else its lessons at school, else follow-up work; null for a day of rest. */
export function dayLabel(sessions: readonly WeekItem[], day: string): string | null {
  const total = dayTotal(sessions, day);
  if (total) return formatMinutes(total);
  const lessons = sessions.filter((s) => s.day === day && s.kind === 'lesson').length;
  if (lessons) return `${lessons} ${lessons === 1 ? 'lesson' : 'lessons'}`;
  const due = sessions.filter((s) => s.day === day && s.kind === 'due').length;
  return due ? `${due} due` : null;
}

/** Study minutes per subject for the week, biggest first, each with its whole-percent share. */
export function weeklyBreakdown(sessions: readonly WeekItem[]) {
  const study = sessions.flatMap((s) => (s.kind === 'study' ? [s] : []));
  const total = study.reduce((n, s) => n + sessionMinutes(s), 0);
  const by = new Map<string, number>();
  study.forEach((s) => by.set(s.subject, (by.get(s.subject) ?? 0) + sessionMinutes(s)));
  const subjects = [...by.entries()]
    .map(([subject, m]) => ({ subject, minutes: m, share: total ? Math.round((m / total) * 100) : 0 }))
    .sort((a, b) => b.minutes - a.minutes);
  return { total, subjects };
}

const DAY_MS = 86_400_000;
const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const parse = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const short = (d: Date, day: string) => `${day} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;

/** The Monday-to-Sunday week around a date, moved by `offset` weeks. */
export function weekRange(today: string, offset: number) {
  const t = parse(today);
  const monday = new Date(t.getTime() - ((t.getUTCDay() + 6) % 7) * DAY_MS + offset * 7 * DAY_MS);
  const days = Array.from({ length: 7 }, (_, i) => iso(new Date(monday.getTime() + i * DAY_MS)));
  const sunday = parse(days[6]);
  return { start: days[0], end: days[6], label: `${short(monday, 'Mon')} – ${short(sunday, 'Sun')}`, days };
}

export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

/** The week's study sessions, lessons and follow-up days as a calendar file (local times), for Export Schedule. */
export function scheduleIcs(sessions: readonly WeekItem[], weekStart: string): string {
  const { days } = weekRange(weekStart, 0);
  const stamp = (date: string, t: string) => `${date.replace(/-/g, '')}T${t.replace(':', '')}00`;
  const events = sessions
    .filter((s) => s.kind !== 'break')
    .map((s, i) => {
      const date = days[WEEKDAYS.indexOf(s.day as (typeof WEEKDAYS)[number])];
      return [
        'BEGIN:VEVENT',
        `UID:maple-${weekStart}-${i}@maple`,
        // A day with no time is an all-day entry.
        ...(s.kind === 'due' ? [`DTSTART;VALUE=DATE:${date.replace(/-/g, '')}`] : [`DTSTART:${stamp(date, s.start)}`, `DTEND:${stamp(date, s.end)}`]),
        `SUMMARY:${s.subject}: ${s.topic}`,
        'END:VEVENT',
      ].join('\r\n');
    });
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Maple//Study Schedule//EN', ...events, 'END:VCALENDAR'].join('\r\n');
}

/** The exported calendar file's name, from the Monday its week starts on (YYYY-MM-DD). */
export const calendarFileName = (weekStart: string) => `maple-study-schedule-${weekStart}.ics`;
