/**
 * The school's Lessons page (Edwin, 21 Dec 2026) as it is drawn, and how the Go API's answer becomes that: how live
 * lessons are going, which ones each teacher held, missed or opened late, how many learners came, and the topics
 * taught. What Maple doesn't know is drawn as not known, never as missed or late.
 */
import { MONTHS } from '@/features/learner/exams/apply/candidateStep';
import type { Tone } from '@/features/portal/tokens';
import type { components } from '@/lib/api/schema';
import type { IconName } from '@/lib/icons';

type Schemas = components['schemas'];
export type LessonsInput = Schemas['SchoolLessons'];
export type LessonInput = Schemas['SchoolLesson'];
export type LessonState = Schemas['SchoolLessonState'];
export type Period = LessonsInput['period'];
type Attendee = Schemas['SchoolLessonDetail']['learners'][number];
type Share = Schemas['LessonShare'];

export const NO_FIGURE = '–';
/** The classes' topics, as the school's curriculum delivery counts them. */
export interface Coverage {
  classes: readonly { class: { id: number }; topics: { done: number; of: number } }[];
}

const PERCENT = 100;
/** Kampala keeps UTC+3 all year. */
const KAMPALA_MS = 3 * 60 * 60 * 1000;
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const LONG_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const PERIODS: readonly { key: Period; label: string }[] = [
  { key: 'day', label: 'Today' },
  { key: 'week', label: 'This week' },
  { key: 'month', label: 'This month' },
  { key: 'term', label: 'This term' },
];

export const STATES: Readonly<Record<LessonState, { label: string; tone: Tone; icon: IconName }>> = {
  upcoming: { label: 'Upcoming', tone: 'blue', icon: 'calendar' },
  waiting: { label: 'Waiting for teacher', tone: 'orange', icon: 'clock' },
  live: { label: 'Live now', tone: 'green', icon: 'live' },
  checking: { label: 'Checking Teams', tone: 'grey', icon: 'clock' },
  held: { label: 'Held', tone: 'purple', icon: 'cap' },
  completed: { label: 'Completed', tone: 'green', icon: 'tick' },
  missed: { label: 'Missed', tone: 'red', icon: 'close' },
  cancelled: { label: 'Cancelled', tone: 'grey', icon: 'minus' },
};

export interface Kpi {
  key: string;
  icon: IconName;
  tone: Tone;
  title: string;
  value: string;
  line: string;
}

export interface TeacherRow {
  id: number;
  name: string;
  photo: string;
  classes: string;
  held: string;
  missed: number;
  onTime: string;
  attendance: string;
  topics: string;
  /** Nothing was scheduled in the dates shown. */
  idle: boolean;
}

export interface LessonRow {
  id: number;
  title: string;
  className: string;
  teacher: string;
  when: string;
  state: (typeof STATES)[LessonState];
  arrival: string;
  late: boolean;
  learners: string;
  recording: string;
}

export interface AttendeeRow {
  id: number;
  name: string;
  label: string;
  tone: Tone;
  line: string;
}

export interface Gauge {
  label: string;
  line: string;
  value: string;
  /** From 0 to 1; null when there is nothing to count. */
  part: number | null;
}

export interface LessonsPage {
  school: string;
  dates: string;
  kpis: Kpi[];
  gauges: Gauge[];
  /** What is on now, still to come or cancelled, in one line each. */
  now: { label: string; value: number }[];
  trend: { labels: string[]; held: number[]; missed: number[]; max: number; empty: boolean };
  teachers: TeacherRow[];
  lessons: LessonRow[];
  count: number;
  page: number;
  pages: number;
}

const local = (iso: string) => new Date(Date.parse(iso) + KAMPALA_MS);
const pad = (n: number) => String(n).padStart(2, '0');
export const clock = (iso: string) => `${pad(local(iso).getUTCHours())}:${pad(local(iso).getUTCMinutes())}`;
const dayMonth = (d: Date) => `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
const fullDate = (d: Date) => `${dayMonth(d)} ${d.getUTCFullYear()}`;
export const lessonWhen = (iso: string) => `${DAYS[local(iso).getUTCDay()]} ${dayMonth(local(iso))}, ${clock(iso)}`;

const percent = (s: Share) => (s.of > 0 ? `${Math.round((s.done * PERCENT) / s.of)}%` : NO_FIGURE);
const ratio = (s: Share) => (s.of > 0 ? `${s.done} of ${s.of}` : NO_FIGURE);
const part = (s: Share) => (s.of > 0 ? s.done / s.of : null);
const said = (s: Share, line: string, none: string) => (s.of > 0 ? line : none);

function range(start: Date, end: Date): string {
  if (start.getTime() === end.getTime()) return fullDate(start);
  if (start.getUTCFullYear() !== end.getUTCFullYear()) return `${fullDate(start)} – ${fullDate(end)}`;
  if (start.getUTCMonth() !== end.getUTCMonth()) return `${dayMonth(start)} – ${fullDate(end)}`;
  return `${start.getUTCDate()}–${fullDate(end)}`;
}

/** The dates a page covers, named when they are the current ones. */
export function periodName(p: Pick<LessonsInput, 'period' | 'back' | 'start' | 'end' | 'term'>): string {
  const [start, end] = [new Date(p.start), new Date(p.end)];
  const dates = p.period === 'month' ? `${LONG_MONTHS[start.getUTCMonth()]} ${start.getUTCFullYear()}` : range(start, end);
  if (p.period === 'term') return `${p.term} · ${dates}`;
  return p.back === 0 ? `${PERIODS.find((x) => x.key === p.period)?.label} · ${dates}` : dates;
}

function kpisOf(t: LessonsInput['totals']): Kpi[] {
  return [
    { key: 'held', icon: 'cap', tone: 'blue', title: 'Lessons held', value: percent(t.held), line: said(t.held, `${ratio(t.held)} due, ${t.completed} completed`, 'No lessons due yet') },
    { key: 'missed', icon: 'alert', tone: t.missed > 0 ? 'red' : 'green', title: 'Missed by teachers', value: String(t.missed), line: t.missed > 0 ? 'Ended without the teacher' : 'No lesson was missed' },
    { key: 'on-time', icon: 'clock', tone: 'purple', title: 'Teachers on time', value: percent(t.on_time), line: said(t.on_time, `${ratio(t.on_time)} opened within 5 minutes`, 'No arrival times yet') },
    { key: 'attendance', icon: 'people', tone: 'green', title: 'Learners’ attendance', value: percent(t.attendance), line: said(t.attendance, `${ratio(t.attendance)} expected learners`, 'No registers yet') },
    { key: 'learners', icon: 'target', tone: 'orange', title: 'Learners on time', value: percent(t.learners_on_time), line: said(t.learners_on_time, `${ratio(t.learners_on_time)} who came were on time`, 'No registers yet') },
  ];
}

function gaugesOf(t: LessonsInput['totals']): Gauge[] {
  // A lesson running now counts as held, and its register isn't due until it ends.
  const ended = t.held.done - t.now;
  const registers = { done: ended - t.unmarked, of: ended };
  const gauge = (label: string, s: Share, what: string): Gauge => ({ label, value: percent(s), part: part(s), line: said(s, `${ratio(s)} ${what}`, 'Nothing to count yet') });
  return [gauge('Teachers on time', t.on_time, 'lessons'), gauge('Learners on time', t.learners_on_time, 'who came'), gauge('Registers taken', registers, 'held lessons that ended')];
}

function topicsOf(classes: readonly { id: number }[], delivery: Coverage | undefined): string {
  const mine = delivery?.classes.filter((d) => classes.some((c) => c.id === d.class.id)) ?? [];
  return ratio(mine.reduce((sum, d) => ({ done: sum.done + d.topics.done, of: sum.of + d.topics.of }), { done: 0, of: 0 }));
}

const teacherRow = (t: LessonsInput['teachers'][number], delivery: Coverage | undefined): TeacherRow => ({
  id: t.id,
  name: t.name,
  photo: t.photo_url,
  classes: [...new Set(t.classes.map((c) => c.name))].join(', '),
  held: ratio(t.held),
  missed: t.missed,
  onTime: ratio(t.on_time),
  attendance: percent(t.attendance),
  topics: topicsOf(t.classes, delivery),
  idle: t.scheduled === 0,
});

/** When the teacher came, or what is known instead. */
function arrivalOf(l: LessonInput): string {
  if (l.teacher_joined_at) return l.late_minutes > 0 ? `${clock(l.teacher_joined_at)}, ${l.late_minutes} min late` : `${clock(l.teacher_joined_at)}, on time`;
  switch (l.state) {
    case 'missed':
      return 'Didn’t come';
    case 'waiting':
      return 'Not here yet';
    case 'held':
    case 'completed':
    case 'live':
      return 'Time not recorded';
    default:
      return NO_FIGURE;
  }
}

function learnersOf(l: LessonInput): string {
  if (l.state !== 'held' && l.state !== 'completed' && l.state !== 'live') return NO_FIGURE;
  if (l.expected === 0) return 'No learners in the class';
  if (l.register || l.attended > 0) return `${l.attended} of ${l.expected}`;
  return l.state === 'live' ? 'None yet' : 'Register not taken';
}

/** A lesson completes itself once its recordings run this long (api/internal/lessoncompletion). */
const ENOUGH_MINUTES = 30;
const SECONDS = 60;

/** What of the lesson's recording is posted: it is what completes a lesson. */
function recordingOf(l: LessonInput): string {
  const minutes = Math.floor(l.recorded_seconds / SECONDS);
  if (l.state === 'completed') return minutes > 0 ? `${minutes} min posted` : 'Length not recorded';
  if (l.recorded_seconds > 0) return `${minutes} min posted, under ${ENOUGH_MINUTES}`;
  return l.state === 'held' ? 'Not posted yet' : NO_FIGURE;
}

export const lessonRow = (l: LessonInput): LessonRow => ({
  id: l.id,
  title: l.title,
  className: l.class.name,
  teacher: l.teacher.name,
  when: lessonWhen(l.starts_at),
  state: STATES[l.state],
  arrival: arrivalOf(l),
  late: l.late_minutes > 0,
  learners: learnersOf(l),
  recording: recordingOf(l),
});

/** The axis ends on a whole step above the busiest day or week. */
const AXIS_STEPS = 4;
const axisMax = (most: number) => Math.max(AXIS_STEPS, Math.ceil(most / AXIS_STEPS) * AXIS_STEPS);

function trendOf(p: LessonsInput): LessonsPage['trend'] {
  const held = p.trend.map((b) => b.held);
  const missed = p.trend.map((b) => b.missed);
  const label = (start: string) => (p.period === 'week' ? `${DAYS[new Date(start).getUTCDay()]} ${new Date(start).getUTCDate()}` : dayMonth(new Date(start)));
  const most = Math.max(0, ...held.map((n, i) => n + missed[i]));
  return { labels: p.trend.map((b) => label(b.start)), held, missed, max: axisMax(most), empty: most === 0 };
}

export function adaptLessons(p: LessonsInput, delivery: Coverage | undefined): LessonsPage {
  const t = p.totals;
  return {
    school: p.school,
    dates: periodName(p),
    kpis: kpisOf(t),
    gauges: gaugesOf(t),
    now: [
      { label: 'Running now', value: t.now },
      { label: 'Waiting for the teacher', value: t.waiting },
      { label: 'Still to come', value: t.upcoming },
      { label: 'Cancelled', value: t.cancelled },
    ],
    trend: trendOf(p),
    teachers: p.teachers.map((x) => teacherRow(x, delivery)),
    lessons: p.lessons.map(lessonRow),
    count: p.count,
    page: p.page,
    pages: Math.max(1, Math.ceil(p.count / p.page_size)),
  };
}

const ATTENDEE: Readonly<Record<Attendee['status'], { label: string; tone: Tone }>> = {
  present: { label: 'Present', tone: 'green' },
  late: { label: 'Late', tone: 'orange' },
  absent: { label: 'Absent', tone: 'red' },
  excused: { label: 'Excused', tone: 'grey' },
};

export function attendeeRows(list: readonly Attendee[]): AttendeeRow[] {
  return list.map((a) => ({
    id: a.id,
    name: a.name,
    ...ATTENDEE[a.status],
    line: a.joined_at ? `Joined ${clock(a.joined_at)}` : a.marked ? 'On the register' : 'Didn’t open the room',
  }));
}

/** The saved report: one row a lesson, after its headings. */
export function reportRows(lessons: readonly LessonInput[]): string[][] {
  const head = ['Date', 'Starts', 'Lesson', 'Class', 'Teacher', 'State', 'Teacher opened the room', 'Teacher minutes late', 'Learners who came', 'Learners expected', 'Learners late', 'Recording minutes'];
  return [
    head,
    ...lessons.map((l) => {
      const counted = learnersOf(l).includes(' of ');
      return [
        fullDate(local(l.starts_at)), clock(l.starts_at), l.title, l.class.name, l.teacher.name, STATES[l.state].label,
        l.teacher_joined_at ? clock(l.teacher_joined_at) : '', l.teacher_joined_at ? String(l.late_minutes) : '',
        counted ? String(l.attended) : '', counted ? String(l.expected) : '', counted ? String(l.late) : '',
        l.recorded_seconds > 0 ? String(Math.floor(l.recorded_seconds / SECONDS)) : '',
      ];
    }),
  ];
}
