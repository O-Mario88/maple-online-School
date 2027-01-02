import type { components } from '@/lib/api/schema';
import { dayName, designClock, shortDate } from '@/lib/format/dates';

export type ApiWeek = components['schemas']['FamilyParentWeek'];
type Span = ApiWeek['week'];

export interface WeekLine {
  readonly label: string;
  readonly value: string;
}

/** A piece of marked work as a laptop's table lays it out. */
export interface MarkedLine extends WeekLine {
  readonly subject: string;
  readonly day: string;
  readonly percent: number;
}

/** Work due or a meeting, with its day for the tile beside it. */
export interface AheadLine extends WeekLine {
  readonly detail: string;
  readonly day: string;
  readonly date: string;
}

/** One of the week's figures at the top of a laptop's page; `share` is how much of it was done, from 0 to 1. */
export interface WeekFigure {
  readonly label: string;
  readonly value: string;
  readonly detail: string;
  readonly share?: number;
}

export interface WeekChoice {
  readonly from: string;
  readonly label: string;
}

export interface WeekView {
  readonly title: string;
  readonly subtitle: string;
  readonly learning: readonly WeekLine[];
  /** The same and the work marked, as a laptop's figures. */
  readonly figures: readonly WeekFigure[];
  /** Each piece of work marked this week and its mark, newest first. */
  readonly marked: readonly MarkedLine[];
  /** Null for an earlier week, which has nothing ahead of it. */
  readonly comingUp: readonly AheadLine[] | null;
  /** The other weeks the page opens, newest first. */
  readonly others: readonly WeekChoice[];
  /** Every week the page opens, newest first, and the one it shows. */
  readonly weeks: readonly WeekChoice[];
  readonly shown: string;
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

const figure = (label: string, { done, of }: { done: number; of: number }, left: string, none: string): WeekFigure =>
  of > 0 ? { label, value: `${done} of ${of}`, detail: done === of ? 'All of them' : `${of - done} ${left}`, share: done / of } : { label, value: '—', detail: none };

function figures(api: ApiWeek): WeekFigure[] {
  const skills = api.new_skills;
  return [
    figure('Lessons attended', api.lessons, 'missed', 'No live classes'),
    figure('Work handed in', api.work, 'not handed in', 'Nothing was due'),
    { label: 'Work marked', value: String(api.marked.length), detail: api.marked.length ? 'By their teachers' : 'Nothing marked' },
    { label: 'New skills', value: String(skills.length), detail: skills.join(', ') || 'None yet' },
  ];
}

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
    figures: figures(api),
    marked: api.marked.map((m) => ({
      label: m.title,
      value: `${m.score}/${m.max_score}`,
      subject: m.subject,
      // The week at the top of the page carries the year.
      day: shortDate(m.at, new Date(m.at)),
      percent: Math.round((m.score * 100) / m.max_score),
    })),
    comingUp: api.current
      ? api.coming_up.map((c) => ({
          label: c.kind === 'meeting' && c.asked ? `${c.title} (not answered yet)` : c.title,
          value: c.kind === 'work' ? `Due ${dayAhead(c.at, now)}` : `${capital(dayAhead(c.at, now))}, ${designClock(c.at)}`,
          detail: c.kind === 'meeting' ? (c.asked ? 'The teacher hasn’t answered yet' : 'Agreed with the teacher') : c.subject,
          day: shortDate(c.at, now).split(' ')[0],
          date: shortDate(c.at, now).split(' ')[1],
        }))
      : null,
    weeks: api.weeks.map((w, i) => ({ from: w.from, label: i === 0 ? `This week, ${spanLabel(w)}` : spanLabel(w) })),
    shown: api.week.from,
    others: api.weeks.filter((w) => w.from !== api.week.from).map((w, i) => ({ from: w.from, label: spanLabel(w) + (i === 0 && !api.current ? ' (this week)' : '') })),
  };
}
