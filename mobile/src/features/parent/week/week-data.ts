import type { components } from '@/lib/api/schema';
import { dayName, designClock, shortDate } from '@/lib/format/dates';

export type ApiWeek = components['schemas']['FamilyParentWeek'];
type Span = ApiWeek['week'];

export interface WeekLine {
  readonly label: string;
  readonly value: string;
}

export interface WeekView {
  readonly title: string;
  readonly subtitle: string;
  readonly learning: readonly WeekLine[];
  /** Each piece of work marked this week and its mark, newest first. */
  readonly marked: readonly WeekLine[];
  /** Null for an earlier week, which has nothing ahead of it. */
  readonly comingUp: readonly WeekLine[] | null;
  /** The other weeks the page opens, newest first. */
  readonly others: readonly { readonly from: string; readonly label: string }[];
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

/** A calendar date read at noon UTC, so its day never shifts with the device's zone. */
const dateOf = (iso: string) => new Date(`${iso}T12:00:00Z`);
const dayMonth = (d: Date) => `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
const fullDay = (d: Date) => `${DAYS[d.getUTCDay()]}, ${dayMonth(d)} ${d.getUTCFullYear()}`;

/** "21 to 27 Dec 2026", "28 Dec 2026 to 3 Jan 2027". */
export function spanLabel({ from, to }: Span): string {
  const a = dateOf(from);
  const b = dateOf(to);
  if (a.getUTCFullYear() !== b.getUTCFullYear()) return `${dayMonth(a)} ${a.getUTCFullYear()} to ${dayMonth(b)} ${b.getUTCFullYear()}`;
  const start = a.getUTCMonth() === b.getUTCMonth() ? String(a.getUTCDate()) : dayMonth(a);
  return `${start} to ${dayMonth(b)} ${b.getUTCFullYear()}`;
}

/** The day of something in the coming week: "today", "Tue". */
const dayAhead = (at: string, now: Date) => (dayName(at, now) === 'Today' ? 'today' : shortDate(at, now).split(' ')[0]);
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const tally = ({ done, of }: { done: number; of: number }, none: string) => (of > 0 ? `${done} of ${of}` : none);

export function weekView(api: ApiWeek, now: Date = new Date()): WeekView {
  const child = api.children.find((c) => c.id === api.selected_child_id);
  return {
    title: api.current ? 'This week at school' : 'A week at school',
    subtitle: [child?.name, `${fullDay(dateOf(api.week.from))} to ${fullDay(dateOf(api.week.to))}`].filter(Boolean).join(' · '),
    learning: [
      { label: 'Lessons attended', value: tally(api.lessons, 'No live classes') },
      { label: 'Work handed in', value: tally(api.work, 'Nothing was due') },
      { label: 'New skills', value: api.new_skills.join(', ') || 'None yet' },
    ],
    marked: api.marked.map((m) => ({ label: m.title, value: `${m.score}/${m.max_score}` })),
    comingUp: api.current
      ? api.coming_up.map((c) => ({
          label: c.kind === 'meeting' && c.asked ? `${c.title} (not answered yet)` : c.title,
          value: c.kind === 'work' ? `Due ${dayAhead(c.at, now)}` : `${capital(dayAhead(c.at, now))}, ${designClock(c.at)}`,
        }))
      : null,
    others: api.weeks.filter((w) => w.from !== api.week.from).map((w, i) => ({ from: w.from, label: spanLabel(w) + (i === 0 && !api.current ? ' (this week)' : '') })),
  };
}
