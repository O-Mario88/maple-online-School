/**
 * Attendance & QR Access (school admin › Attendance) on the Go API: the day's answer
 * (GET /api/v1/schools/{school}/attendance/) mapped onto the shape the approved design draws. The labels, icons and
 * tones are the design's; every count, rate, scan, alert and notice is the API's. A rate with nothing behind it
 * shows as a dash rather than a made-up figure.
 */
import type { AttendanceSample } from '@/features/school/admin/AttendanceViews';
import type { Tone } from '@/features/portal/tokens';
import type { components } from '@/lib/api/schema';
import type { IconName } from '@/lib/icons';
import { csv } from '@/lib/files/csv';
import { coverSource } from '@/lib/library/library';

type Page = components['schemas']['AttendancePage'];
type Rate = components['schemas']['AttendanceRate'];
type Alert = Page['alerts'][number];
type ClassRow = AttendanceSample['byClass'][number];
type Look = { icon: IconName; tone: Tone };

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** Kampala is three hours ahead of UTC all year. */
const KAMPALA_OFFSET_MS = 3 * 3_600_000;
/** The design's grade table shows six grades and its alerts card four; View All shows the rest. */
const GRADE_ROWS = 6;
const ALERT_ROWS = 4;
const DASH = '—';
/** The scanner's modes, as the design names them. */
const MODES = ['Gate Entry', 'Gate Exit', 'Lesson Check'] as const;
/** Alerts to a parent are about one learner; the rest look as their kind does. */
const PARENT_ALERT: Look = { icon: 'alert', tone: 'orange' };
const ALERT_LOOK: Readonly<Record<Alert['kind'], Look>> = {
  late: { icon: 'clock', tone: 'red' },
  absent: { icon: 'alert', tone: 'red' },
  early_exit: { icon: 'arrowLeft', tone: 'orange' },
  denied: { icon: 'close', tone: 'red' },
  lesson: { icon: 'clock', tone: 'blue' },
  leave: { icon: 'calendar', tone: 'purple' },
  update: { icon: 'megaphone', tone: 'blue' },
};

const parts = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return { y, m, d, weekday: new Date(Date.UTC(y, m - 1, d)).getUTCDay() };
};

/** "2026-03-10" as the date picker names it, "Tue, Mar 10, 2026". */
export function dayLabel(day: string): string {
  const p = parts(day);
  return `${DAYS[p.weekday]}, ${MONTHS[p.m - 1]} ${p.d}, ${p.y}`;
}

const shortDay = (day: string): string => {
  const p = parts(day);
  return `${MONTHS[p.m - 1]} ${p.d}`;
};

/** A moment as Kampala's clock shows it, "7:18 AM". */
export function kampalaClock(at: string): string {
  const t = new Date(Date.parse(at) + KAMPALA_OFFSET_MS);
  const h = t.getUTCHours();
  return `${h % 12 || 12}:${String(t.getUTCMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

const count = (n: number): string => n.toLocaleString('en-US');
const pct = (n: number | null): string => (n === null ? DASH : `${n.toFixed(1)}%`);
/** Whether anything is known of the day: with no register taken, or no teacher through the gate, there is no rate. */
const registersTaken = (s: Pick<Page['students'], 'present' | 'late' | 'absent'>) => s.present + s.late + s.absent > 0;
const teachersSeen = (t: Page['teachers']) => t.on_time + t.late > 0;

const share = (part: number, whole: number): number | null => (whole > 0 ? Math.round((1000 * part) / whole) / 10 : null);

/** The change since a week before, as the design writes it: "↑ +1.4%" or "↓ -0.3%"; nothing when either is missing. */
function change(r: Rate): string {
  if (r.now === null || r.before === null) return '';
  const d = Math.round((r.now - r.before) * 10) / 10;
  return d < 0 ? `↓ ${d.toFixed(1)}%` : `↑ +${d.toFixed(1)}%`;
}

function incidentsChange({ now, before }: Page['insights']['incidents']): string {
  if (before > 0) {
    const d = Math.round(((now - before) / before) * 100);
    return d <= 0 ? `↓ ${d}%` : `↑ +${d}%`;
  }
  return now > 0 ? `↑ ${now} more` : 'No change';
}

function stats(p: Page): AttendanceSample['stats'] {
  const s = p.students;
  const t = p.teachers;
  const teachersIn = t.on_time + t.late;
  const studentRate = pct(share(s.present, s.total));
  const teacherRate = pct(share(teachersIn, t.total));
  const students = registersTaken(s) ? { sub: `Present: ${count(s.present)} (${studentRate})`, short: `${studentRate} present` } : { sub: 'No register yet', short: 'No register yet' };
  const staff = teachersSeen(t) ? { sub: `Present: ${count(teachersIn)} (${teacherRate})`, short: `${teacherRate} present` } : { sub: 'No arrivals yet', short: 'No arrivals yet' };
  const gateChange = change(p.gate_rate);
  return [
    { value: count(s.total), label: 'Students', ...students, subTone: 'green', icon: 'people', tone: 'green' },
    { value: count(t.total), label: 'Teachers', ...staff, subTone: 'green', icon: 'person', tone: 'blue' },
    { value: count(s.late + t.late), label: 'Late Arrivals', sub: `Students: ${s.late} | Teachers: ${t.late}`, short: `${s.late} pupils, ${t.late} staff`, icon: 'clock', tone: 'orange' },
    { value: count(s.absent + t.absent), label: 'Absent', sub: `Students: ${s.absent} | Teachers: ${t.absent}`, short: `${s.absent} pupils, ${t.absent} staff`, icon: 'alert', tone: 'red' },
    { value: count(p.check_ins), label: 'Total Check-ins', sub: 'Gate + Lessons + Exit', short: 'Gate, lesson, exit', icon: 'bolt', tone: 'purple' },
    {
      value: pct(p.gate_rate.now),
      label: 'Gate Check-in Rate',
      sub: gateChange ? `${gateChange} vs last week` : '',
      short: gateChange ? `${gateChange} this week` : '',
      subTone: gateChange.startsWith('↓') ? 'red' : 'green',
      icon: 'shield',
      tone: 'green',
    },
  ];
}

function teachers(t: Page['teachers']): AttendanceSample['teachers'] {
  const row = (status: string, n: number, look: Look) => ({
    status,
    count: n,
    pct: pct(share(n, t.total) ?? 0),
    value: t.total > 0 ? Math.round((1000 * n) / t.total) / 1000 : 0,
    ...look,
  });
  return [
    row('Present (On Time)', t.on_time, { tone: 'green', icon: 'check' }),
    row('Present (Late)', t.late, { tone: 'orange', icon: 'clock' }),
    row('Absent', t.absent, { tone: 'red', icon: 'close' }),
    row('On Leave', t.on_leave, { tone: 'grey', icon: 'minus' }),
  ];
}

function insights(i: Page['insights']): AttendanceSample['insights'] {
  return [
    { label: 'Lesson Attendance', value: pct(i.lesson.now), delta: change(i.lesson), icon: 'check', tone: 'blue' },
    { label: 'Daily Commute', value: pct(i.commute.now), delta: change(i.commute), icon: 'bolt', tone: 'orange' },
    { label: 'Clocked Out (Evening)', value: pct(i.clocked_out.now), delta: change(i.clocked_out), icon: 'arrowRight', tone: 'green' },
    { label: 'Leave & Absence', value: `${i.on_leave} (On Leave)`, delta: `${i.absent} (Absent)`, icon: 'calendar', tone: 'red' },
    { label: 'Discipline & Conduct', value: `${i.incidents.now} Incidents`, delta: incidentsChange(i.incidents), icon: 'shield', tone: 'green' },
    { label: 'Health & Wellness', value: `${i.health_reports} Reports`, delta: i.health_reports > 0 ? 'Follow up' : 'On Track', icon: 'heart', tone: 'red' },
  ];
}

function scanStatus(s: Page['live'][number]): string {
  if (s.result === 'denied') return 'Denied';
  if (s.result === 'late') return 'Late';
  return s.mode === 'exit' ? 'Out' : 'In';
}

function live(p: Page, apiBase: string): AttendanceSample['live'] {
  return p.live.map((s) => ({
    name: s.name,
    detail: s.role === 'teacher' ? `${s.place} Teacher` : `${s.place} • Student`,
    time: kampalaClock(s.at),
    status: scanStatus(s),
    avatar: coverSource(s.photo_url, apiBase),
  }));
}

const STAFF_LOOK: Readonly<Record<Page['staff'][number]['status'], { status: string; tone: Tone }>> = {
  on_time: { status: 'On time', tone: 'green' },
  late: { status: 'Late', tone: 'orange' },
  leave: { status: 'On leave', tone: 'grey' },
  not_in: { status: 'Not in yet', tone: 'red' },
};

/** A teacher's day as the View All list shows it. */
export interface StaffRow {
  name: string;
  status: string;
  /** When they came through the gate, or empty. */
  time: string;
  tone: Tone;
}

function average(values: readonly (number | null)[]): string {
  const known = values.filter((v) => v !== null);
  return known.length > 0 ? pct(Math.round((known.reduce((a, b) => a + b, 0) / known.length) * 10) / 10) : DASH;
}

export interface AttendanceDesign {
  attendance: AttendanceSample;
  /** Every grade; the design's table shows the first six until View All. */
  allGrades: ClassRow[];
  /** Every alert of the day; the design's card shows the first four until View All. */
  allAlerts: AttendanceSample['alerts'];
  /** Each teacher's day, by name. */
  staff: StaffRow[];
  /** The date picker's days: the one shown and the school day before it. */
  dates: readonly { label: string; day: string }[];
  /** The trend legend, with each line's average. */
  legend: readonly [string, string];
}

export function attendanceDesign(p: Page, apiBase: string): AttendanceDesign {
  const allGrades: ClassRow[] = p.grades.map((g) => ({ ...g, rate: registersTaken(g) ? pct(share(g.present, g.enrolled)) : DASH }));
  const studentsTrend = p.trend.map((t) => t.students);
  const teachersTrend = p.trend.map((t) => t.teachers);
  const s = p.students;
  const allAlerts: AttendanceSample['alerts'] = p.alerts.map((a) => ({
    title: a.title,
    body: a.body,
    when: kampalaClock(a.at),
    ...(a.audience === 'parent' ? PARENT_ALERT : ALERT_LOOK[a.kind]),
  }));
  return {
    attendance: {
      date: dayLabel(p.date),
      stats: stats(p),
      overview: { present: s.present, late: s.late, absent: s.absent, total: s.total, rate: registersTaken(s) ? pct(share(s.present, s.total)) : DASH },
      trend: { labels: p.trend.map((t) => shortDay(t.date)), students: studentsTrend, teachers: teachersTrend },
      punctuality: [
        { who: 'Students', pct: p.punctuality.students.now ?? 0, delta: change(p.punctuality.students), tone: 'green', icon: 'person' },
        { who: 'Teachers', pct: p.punctuality.teachers.now ?? 0, delta: change(p.punctuality.teachers), tone: 'blue', icon: 'person' },
      ],
      byClass: allGrades.slice(0, GRADE_ROWS),
      teachers: teachers(p.teachers),
      gate: [
        { label: 'Gate Entries (In)', value: count(p.gate.entries), icon: 'arrowRight', tone: 'green' },
        { label: 'Gate Exits (Out)', value: count(p.gate.exits), icon: 'arrowLeft', tone: 'red' },
        { label: 'On Campus Now', value: count(p.gate.on_campus), icon: 'people', tone: 'green' },
        { label: 'Bus Arrivals', value: count(p.gate.bus_arrivals), icon: 'bolt', tone: 'orange' },
        { label: 'Bus Departures', value: count(p.gate.bus_departures), icon: 'bolt', tone: 'blue' },
      ],
      live: live(p, apiBase),
      alerts: allAlerts.slice(0, ALERT_ROWS),
      insights: insights(p.insights),
      comms: [
        { title: 'Parent Notifications', body: `${count(p.comms.parents)} sent today`, icon: 'mail', tone: 'orange' },
        { title: 'Teacher Reminders', body: `${count(p.comms.teachers)} sent`, icon: 'phone', tone: 'blue' },
        { title: 'Announcements', body: p.comms.announcement ? `${p.comms.announcement} sent` : 'None sent today', icon: 'megaphone', tone: 'orange' },
      ],
      modes: MODES,
      scanQueue: [],
    },
    allGrades,
    allAlerts,
    staff: p.staff.map((t) => ({ name: t.name, time: t.arrived ? kampalaClock(t.arrived) : '', ...STAFF_LOOK[t.status] })),
    dates: [
      { label: dayLabel(p.date), day: p.date },
      { label: dayLabel(p.previous), day: p.previous },
    ],
    legend: [`Students (Avg. ${average(studentsTrend)})`, `Teachers (Avg. ${average(teachersTrend)})`],
  };
}

/** The day as a report: the totals, the rates, every grade and each teacher's day. No learner is named. */
export function attendanceCsv(d: AttendanceDesign): string {
  const at = d.attendance;
  const o = at.overview;
  return csv([
    ['Attendance report'],
    ['Day', at.date],
    [],
    ['Measure', 'Value'],
    ['Students', o.total],
    ['Students present', o.present],
    ['Students late', o.late],
    ['Students absent', o.absent],
    ...at.teachers.map((t) => [`Teachers ${t.status.toLowerCase()}`, t.count]),
    ...at.stats.slice(4).map((x) => [x.label, x.value]),
    ...at.punctuality.map((x) => [`${x.who} on time`, `${x.pct}%`]),
    ...at.gate.map((g) => [g.label, g.value]),
    [],
    ['Grade', 'Total', 'Present', 'Late', 'Absent', 'Rate'],
    ...d.allGrades.map((g) => [g.grade, g.enrolled, g.present, g.late, g.absent, g.rate]),
    [],
    ['Teacher', 'Status', 'Arrived'],
    ...d.staff.map((t) => [t.name, t.status, t.time]),
  ]);
}
