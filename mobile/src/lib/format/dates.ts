/**
 * Dates and times the way Maple's schools read them: Ugandan English (day before month, 24-hour
 * clock) in the school's time zone, so "today" is Kampala's day whatever the device is set to.
 * Every screen formats dates through here; none formats its own.
 */
export const SCHOOL_TIME_ZONE = 'Africa/Kampala';
const LOCALE = 'en-GB'; // Ugandan English writes dates as British English does: "Tue 10 Nov".

type DateLike = string | Date;

const toDate = (d: DateLike): Date => (typeof d === 'string' ? new Date(d) : d);

/** The calendar day in the school's zone, as YYYY-MM-DD, for comparing days. */
export function schoolDay(d: DateLike): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: SCHOOL_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(toDate(d));
}

function parts(d: DateLike, options: Intl.DateTimeFormatOptions): Record<string, string> {
  return Object.fromEntries(new Intl.DateTimeFormat(LOCALE, { timeZone: SCHOOL_TIME_ZONE, ...options }).formatToParts(toDate(d)).map((p) => [p.type, p.value]));
}

/** Three-letter month names. Fixed here because some systems' British English writes "Sept". */
export const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

/** "Tue 10 Nov", with the year when it isn't this year's: "Tue 5 Jan 2027". */
export function shortDate(d: DateLike, now: Date = new Date()): string {
  const p = parts(d, { weekday: 'short', day: 'numeric', month: 'numeric', year: 'numeric' });
  const sameYear = schoolDay(d).slice(0, 4) === schoolDay(now).slice(0, 4);
  return [p.weekday, String(Number(p.day)), MONTH_SHORT[Number(p.month) - 1], sameYear ? null : p.year].filter(Boolean).join(' ');
}

/** "10 Dec 2026": a date with its year, such as when something was last updated. */
export function dayMonthYear(d: DateLike): string {
  const p = parts(d, { day: 'numeric', month: 'numeric', year: 'numeric' });
  return `${Number(p.day)} ${MONTH_SHORT[Number(p.month) - 1]} ${p.year}`;
}

/** "28 Dec": a due date in a line of facts, with the year when it isn't this year's. */
export function shortDayMonth(d: DateLike, now: Date = new Date()): string {
  const p = parts(d, { day: 'numeric', month: 'numeric', year: 'numeric' });
  const sameYear = schoolDay(d).slice(0, 4) === schoolDay(now).slice(0, 4);
  return [String(Number(p.day)), MONTH_SHORT[Number(p.month) - 1], sameYear ? null : p.year].filter(Boolean).join(' ');
}

/** "Oct 25, 2026": month first, as the designed finance pages date payments and deadlines. */
export function monthDayYear(d: DateLike): string {
  const p = parts(d, { day: 'numeric', month: 'numeric', year: 'numeric' });
  return `${MONTH_SHORT[Number(p.month) - 1]} ${Number(p.day)}, ${p.year}`;
}

/** "Saturday 7 November": the date line above a page's greeting. */
export function longDate(d: DateLike): string {
  const p = parts(d, { weekday: 'long', day: 'numeric', month: 'long' });
  return `${p.weekday} ${p.day} ${p.month}`;
}

/** "17:05" on the school's clock. */
export function timeOfDay(d: DateLike): string {
  const p = parts(d, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  return `${p.hour}:${p.minute}`;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function dayOffset(d: DateLike, now: Date): number {
  return Math.round((Date.parse(schoolDay(d)) - Date.parse(schoolDay(now))) / DAY_MS);
}

/** "Today", "Yesterday" or "23 Dec": the day a message or an event is listed under. */
export function dayName(d: DateLike, now: Date = new Date()): string {
  const offset = dayOffset(d, now);
  if (offset === 0) return 'Today';
  if (offset === -1) return 'Yesterday';
  return shortDayMonth(d, now);
}

/** Whether work is past its due time; open-ended work never is. */
export function isOverdue(due: DateLike | null | undefined, now: Date = new Date()): boolean {
  return due != null && toDate(due).getTime() < now.getTime();
}

/** "Due today, 17:00", "Due tomorrow, 17:00", "Due Thu 12 Nov", "Overdue since Thu 5 Nov", or null without a due date. */
export function dueLabel(due: DateLike | null | undefined, now: Date = new Date()): string | null {
  if (due == null) return null;
  if (isOverdue(due, now)) return `Overdue since ${shortDate(due, now)}`;
  const offset = dayOffset(due, now);
  if (offset === 0) return `Due today, ${timeOfDay(due)}`;
  if (offset === 1) return `Due tomorrow, ${timeOfDay(due)}`;
  return `Due ${shortDate(due, now)}`;
}

/** "Sun 8 Nov, 18:00": when a class or lesson happens. */
export function whenLabel(d: DateLike, now: Date = new Date()): string {
  return `${shortDate(d, now)}, ${timeOfDay(d)}`;
}

/** "10:00 AM": a time of day in Kampala on the 12-hour clock, as the designed pages write it. */
export function designClock(d: DateLike): string {
  const p = parts(d, { hour: 'numeric', minute: '2-digit', hourCycle: 'h23' });
  const hour = Number(p.hour);
  return `${hour % 12 || 12}:${p.minute} ${hour < 12 ? 'AM' : 'PM'}`;
}

/** "Today, 10:24 AM", or "Oct 18, 2026, 9:00 AM" before today: when something happened, as the designed pages' activity lists write it. */
export function designWhen(d: DateLike, now: Date = new Date()): string {
  return `${schoolDay(d) === schoolDay(now) ? 'Today' : monthDayYear(d)}, ${designClock(d)}`;
}

/** Kampala keeps UTC+3 all year (no daylight saving), so 17:00 there is 14:00 UTC. */
const KAMPALA_UTC_OFFSET_HOURS = 3;
/** Work a teacher sets falls due at the end of the school day. */
export const SCHOOL_DUE_HOUR = 17;

/** 17:00 school time on a calendar day (year, month 1–12, day), as an ISO time. */
function dueOn(year: number, month: number, day: number): string {
  return new Date(Date.UTC(year, month - 1, day, SCHOOL_DUE_HOUR - KAMPALA_UTC_OFFSET_HOURS)).toISOString();
}

/** A school-time hour on a day written YYYY-MM-DD, as an ISO time: work opens at 0 and falls due at SCHOOL_DUE_HOUR. */
export function schoolTime(day: string, hour: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, hour - KAMPALA_UTC_OFFSET_HOURS)).toISOString();
}

/** 17:00 school time, n school-calendar days from today: the quick picks on the new-assignment form. */
export function dueInDays(n: number, now: Date = new Date()): string {
  const [y, m, d] = schoolDay(now).split('-').map(Number);
  const day = new Date(Date.UTC(y, m - 1, d + n));
  return dueOn(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate());
}

const NO_SUCH_DAY = 'That day doesn’t exist. Write it as DD/MM/YYYY.';

/** A typed DD/MM/YYYY as its parts and as YYYY-MM-DD; null when it isn't written that way, "missing" when no such day exists. */
function readDay(text: string): { year: number; month: number; day: number; typed: string } | null | 'missing' {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text.trim());
  if (!m) return null;
  const [day, month, year] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return 'missing';
  return { year, month, day, typed: `${m[3]}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}` };
}

/** A typed due day, DD/MM/YYYY, due at 17:00 school time; today or later only. */
export function parseDueDay(text: string, now: Date = new Date()): { iso: string } | { error: string } {
  const d = readDay(text);
  if (d === null) return { error: 'Write the day as DD/MM/YYYY, for example 14/11/2026.' };
  if (d === 'missing') return { error: NO_SUCH_DAY };
  if (d.typed < schoolDay(now)) return { error: 'That day has passed. Choose today or later.' };
  return { iso: dueOn(d.year, d.month, d.day) };
}

/** A typed day money came in, DD/MM/YYYY, as YYYY-MM-DD; today or earlier only. */
export function parsePastDay(text: string, now: Date = new Date()): { day: string } | { error: string } {
  const d = readDay(text);
  if (d === null) return { error: 'Write the day as DD/MM/YYYY, for example 05/11/2026.' };
  if (d === 'missing') return { error: NO_SUCH_DAY };
  if (d.typed > schoolDay(now)) return { error: 'That day hasn’t come yet. Choose today or earlier.' };
  return { day: d.typed };
}

/** A typed DD/MM/YYYY day, any day, as YYYY-MM-DD: an installment plan's dates. */
export function parseDay(text: string): { day: string } | { error: string } {
  const d = readDay(text);
  if (d === null) return { error: 'Write the day as DD/MM/YYYY, for example 15/01/2026.' };
  if (d === 'missing') return { error: NO_SUCH_DAY };
  return { day: d.typed };
}

/** YYYY-MM-DD as the DD/MM/YYYY a person types. */
export function typedDay(day: string): string {
  const [y, m, d] = day.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}
