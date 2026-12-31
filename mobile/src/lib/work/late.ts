/** How late a piece of work came in, as both the learner and the teacher read it. */

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const count = (n: number, unit: string): string => `${n} ${unit}${n === 1 ? '' : 's'}`;

/** "1 day", "3 hours" or "20 minutes"; "" for work that came in on time. */
export function lateBy(seconds: number): string {
  if (seconds <= 0) return '';
  if (seconds >= DAY) return count(Math.floor(seconds / DAY), 'day');
  if (seconds >= HOUR) return count(Math.floor(seconds / HOUR), 'hour');
  return count(Math.max(1, Math.floor(seconds / MINUTE)), 'minute');
}
