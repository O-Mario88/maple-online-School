/**
 * School admin › Timetable on the Go API: the API's answer (/api/v1/schools/{school}/timetable/) put into the shapes
 * the approved design draws (mock/school-admin.ts `timetable`): the school day's rows with each weekday's lesson, the
 * week's range, what is left to schedule, the double bookings, the substitutes, and the pickers' names.
 */
import type { components } from '@/lib/api/schema';
import type { Lesson, Slot, Subject } from '@/mock/school-admin';

export type ApiLesson = components['schemas']['SchoolTimetableLesson'];
export type ApiPeriod = components['schemas']['SchoolTimetablePeriod'];
export type ApiPage = components['schemas']['SchoolTimetablePage'];
type ApiRef = { id: number; name: string };
type ApiWeek = { start: string; days: readonly { date: string; dow: string }[] };

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] as const;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const NOON = 12;
const NONE = '—';

/** Each subject's colour on the grid: the design's (mock/school-admin.ts SUBJECT_TONE, which a test holds it to). */
export const SUBJECT_TONE: Readonly<Record<Subject, 'blue' | 'red' | 'orange' | 'purple' | 'green' | 'grey'>> = {
  English: 'blue',
  Mathematics: 'green',
  Science: 'purple',
  'C.R.E.': 'orange',
  'Social Studies': 'red',
  ICT: 'blue',
  Art: 'orange',
  Music: 'purple',
  'P.E.': 'green',
  Guidance: 'green',
  Library: 'purple',
  Literacy: 'purple',
};

/** A period with nothing in it, as the design shows a freed slot. */
export const FREE_PERIOD: Lesson = { subject: 'Library', label: 'Free period', room: NONE, teacher: NONE };

/** The design's subjects (each with its colour), by their curriculum names and the school's own. */
const SUBJECTS: Readonly<Record<string, Subject>> = {
  English: 'English',
  Mathematics: 'Mathematics',
  Science: 'Science',
  'Integrated Science': 'Science',
  'C.R.E.': 'C.R.E.',
  'Christian Religious Education': 'C.R.E.',
  'Social Studies': 'Social Studies',
  ICT: 'ICT',
  'Information and Communication Technology': 'ICT',
  Art: 'Art',
  'Art and Design': 'Art',
  Music: 'Music',
  'P.E.': 'P.E.',
  'Physical Education': 'P.E.',
  Guidance: 'Guidance',
  Library: 'Library',
  Literacy: 'Literacy',
  'Literacy I': 'Literacy',
};

const subjectOf = (...names: (string | undefined)[]): Subject => names.map((n) => (n ? SUBJECTS[n] : undefined)).find(Boolean) ?? 'Library';

/** 13:40 → 1:40, 08:00 → 8:00: the design's clock. */
export function clock12(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  const hour = h > NOON ? h - NOON : h;
  return `${hour}:${String(m).padStart(2, '0')}`;
}

export const span = (start: string, end: string): string => `${clock12(start)} – ${clock12(end)}`;

/** The lesson's name: the school's own for it, else its subject's. */
export const nameOf = (l: Pick<ApiLesson, 'label' | 'subject'>): string => l.label || l.subject?.name || '';

export function lessonFromApi(l: ApiLesson): Lesson {
  const subject = subjectOf(l.label, l.subject?.name);
  return { subject, label: l.label && l.label !== subject ? l.label : undefined, room: l.room?.name || NONE, teacher: l.teacher?.name || NONE };
}

/** The school day's rows; ids holds each cell's lesson id (null for a free period), by row and weekday. */
export function slotsFromApi(periods: readonly ApiPeriod[], lessons: readonly ApiLesson[]): { slots: Slot[]; ids: (number | null)[][] } {
  const slots: Slot[] = [];
  const ids: (number | null)[][] = [];
  for (const p of periods) {
    const time = span(p.start, p.end);
    if (p.label) {
      slots.push({ time, label: p.label });
      ids.push(DAYS.map(() => null));
      continue;
    }
    const cells = DAYS.map((_, day) => lessons.find((l) => l.day === day && l.start === p.start) ?? null);
    slots.push({ time, lessons: cells.map((l) => (l ? lessonFromApi(l) : FREE_PERIOD)) });
    ids.push(cells.map((l) => l?.id ?? null));
  }
  return { slots, ids };
}

const dayMonth = (iso: string): string => `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}`;

export const rangeOfWeek = (w: ApiWeek): string => `${dayMonth(w.days[0].date)} – ${dayMonth(w.days[w.days.length - 1].date)}, ${w.days[w.days.length - 1].date.slice(0, 4)}`;

export const daysFromWeek = (w: ApiWeek): { dow: string; date: string }[] => w.days.map((d) => ({ dow: d.dow, date: dayMonth(d.date) }));

export function unscheduledFromApi(u: { subject: ApiRef | null; label: string; periods: number }, cls: string) {
  return { subject: subjectOf(u.label, u.subject?.name), label: u.label || u.subject?.name || '', cls, periods: `${u.periods} ${u.periods === 1 ? 'period' : 'periods'}/week` };
}

/** Primary 4A → P4A, Senior 2 East → S2 East. */
export const shortClass = (name: string): string => name.replace(/^Primary (\d)/, 'P$1').replace(/^Senior (\d)/, 'S$1');

/** P4 → Primary 4, S3 → Senior 3. */
export const gradeName = (grade: string): string => grade.replace(/^P(\d)$/, 'Primary $1').replace(/^S(\d)$/, 'Senior $1');

export function conflictFromApi(c: { kind: string; lesson: ApiLesson; with: ApiLesson }): { title: string; body: string } {
  const [a, b] = [c.with, c.lesson];
  const who = c.kind === 'teacher' ? b.teacher?.name : c.kind === 'room' ? b.room?.name : b.class.name;
  const title =
    c.kind === 'learners'
      ? `${shortClass(a.class.name)} and ${shortClass(b.class.name)} share learners`
      : c.kind === 'class'
        ? `${who} has two lessons at once`
        : `${who} is double-booked`;
  const what =
    nameOf(a) === nameOf(b)
      ? `${nameOf(a)} for ${shortClass(a.class.name)} and ${shortClass(b.class.name)}`
      : `${nameOf(a)} for ${shortClass(a.class.name)} and ${nameOf(b)} for ${shortClass(b.class.name)}`;
  const where = a.room && b.room && a.room.name === b.room.name ? `both in ${a.room.name}` : `in ${a.room?.name ?? 'no room'} and ${b.room?.name ?? 'no room'}`;
  return { title, body: `${DAYS[b.day]} ${clock12(b.start)} – ${what}, ${where}` };
}

export function substituteFromApi(s: { teacher: ApiRef; subjects: readonly string[]; free: { start: string; end: string } }, day: number) {
  return { name: s.teacher.name, subjects: s.subjects.join(', '), free: `Free ${DAYS[day]} ${span(s.free.start, s.free.end)}` };
}

/** Why the Substitutes list is empty, in the server's own words where it refused; nothing while it loads or has names. */
export function substitutesNote(s: { picked: boolean; loading: boolean; error: Error | null; found: number }): string {
  if (!s.picked) return 'Pick a lesson, then find a substitute for it.';
  if (s.error) return s.error.message;
  return s.loading || s.found > 0 ? '' : 'No teacher is free for the whole of this lesson.';
}

/** Term 3 2026 → Term 3 of 2026; a term not named by its year takes its start's. */
export function termParts(t: { name: string; start: string; year?: number }): { term: string; year: string } {
  const m = /^(.*\S)\s+(\d{4})$/.exec(t.name);
  return { term: m ? m[1] : t.name, year: t.year ? String(t.year) : m ? m[2] : t.start.slice(0, 4) };
}

const DAY_MS = 86_400_000;
const WEEK_DAYS = 7;
/** The phone's week picker, by weeks from this one. */
export const WEEK_NAMES: Readonly<Record<string, number>> = { 'Last Week': -1, 'This Week': 0, 'Next Week': 1 };

/** The Monday `weeks` weeks from the Monday given (as dates, so no clock or zone shifts it). */
export function shiftWeek(monday: string, weeks: number): string {
  const t = Date.UTC(Number(monday.slice(0, 4)), Number(monday.slice(5, 7)) - 1, Number(monday.slice(8, 10))) + weeks * WEEK_DAYS * DAY_MS;
  return new Date(t).toISOString().slice(0, 10);
}

/** This, next or last week; any other week by its Monday. */
export function weekName(monday: string, thisMonday: string): string {
  const name = Object.keys(WEEK_NAMES).find((n) => shiftWeek(thisMonday, WEEK_NAMES[n]) === monday);
  return name ?? `Week of ${dayMonth(monday)}`;
}

/** This week's Monday, on the device's calendar. */
export function thisMonday(now: Date): string {
  const back = (now.getDay() + 6) % WEEK_DAYS;
  return dateText(new Date(now.getFullYear(), now.getMonth(), now.getDate() - back));
}

const dateText = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** The day a page that shows one day at a time opens on: today's place in the week, or its first day. */
export const dayToOpen = (w: ApiWeek, now: Date): number => Math.max(0, w.days.findIndex((d) => d.date === dateText(now)));
