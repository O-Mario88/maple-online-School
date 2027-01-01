import type { components } from '@/lib/api/schema';
import { attendance } from '@/mock/school-admin';

import { attendanceCsv, attendanceDesign, dayLabel } from './attendance-design';

type Page = components['schemas']['AttendancePage'];

const nb = (now: number | null, before: number | null) => ({ now, before });

/** The API's answer for the design's school on the day the local design database was seeded. */
const PAGE: Page = {
  school: 1,
  date: '2026-03-10',
  previous: '2026-03-09',
  students: { total: 1248, present: 1181, late: 23, absent: 5 },
  teachers: { total: 87, on_time: 80, late: 5, absent: 0, on_leave: 2 },
  check_ins: 1258,
  gate_rate: nb(99.2, 97.8),
  trend: [
    { date: '2026-02-10', students: 94.4, teachers: 97.5 },
    { date: '2026-02-17', students: 94.9, teachers: 97.8 },
    { date: '2026-02-24', students: 95.2, teachers: 98 },
    { date: '2026-03-03', students: 94.6, teachers: 97.6 },
    { date: '2026-03-10', students: 94.6, teachers: 97.7 },
  ],
  punctuality: { students: nb(95.8, 93.7), teachers: nb(98.3, 97.5) },
  grades: [
    { grade: 'Primary 4', enrolled: 162, present: 156, late: 4, absent: 2 },
    { grade: 'Primary 5', enrolled: 148, present: 140, late: 6, absent: 2 },
    { grade: 'Primary 6', enrolled: 155, present: 147, late: 5, absent: 3 },
    { grade: 'Primary 7', enrolled: 142, present: 137, late: 3, absent: 2 },
    { grade: 'Senior 1', enrolled: 220, present: 208, late: 7, absent: 5 },
    { grade: 'Senior 2', enrolled: 138, present: 129, late: 6, absent: 3 },
    { grade: 'Senior 3', enrolled: 6, present: 0, late: 0, absent: 0 },
  ],
  gate: { entries: 1258, exits: 1246, on_campus: 1201, bus_arrivals: 12, bus_departures: 12 },
  live: [
    { name: 'Daniel Okello', role: 'student', place: 'Primary 4A', mode: 'entry', result: 'ok', at: '2026-03-10T07:18:00+03:00', photo_url: '/api/v1/media/a/?sig=1' },
    { name: 'Mr. James Otim', role: 'teacher', place: 'Mathematics', mode: 'entry', result: 'ok', at: '2026-03-10T04:16:00Z', photo_url: null },
    { name: 'Grace Akol', role: 'student', place: 'Primary 4A', mode: 'entry', result: 'late', at: '2026-03-10T07:15:00+03:00', photo_url: null },
  ],
  alerts: [
    { kind: 'late', audience: 'office', title: '23 students arrived late this morning', body: 'Most from Primary 5 (6) and Primary 7 (5)', at: '2026-03-10T07:30:00+03:00' },
    { kind: 'late', audience: 'parent', title: 'Grace Akol – Late (3rd time this week)', body: 'Auto alert sent to parent', at: '2026-03-10T07:15:00+03:00' },
    { kind: 'lesson', audience: 'teacher', title: 'Mr. Henry Ochan – No lesson check-in (P.2)', body: 'Reminder sent to teacher', at: '2026-03-10T09:45:00+03:00' },
    { kind: 'leave', audience: 'teacher', title: '2 teachers on approved leave today', body: 'Mrs. Nambooze, Mr. Lwanyaga', at: '2026-03-10T06:00:00+03:00' },
  ],
  staff: [
    { name: 'Mr. James Otim', status: 'on_time', arrived: '2026-03-10T07:16:00+03:00' },
    { name: 'Mr. Henry Ochan', status: 'not_in', arrived: null },
    { name: 'Mrs. Nambooze', status: 'leave', arrived: null },
    { name: 'Ms. Late', status: 'late', arrived: '2026-03-10T05:05:00Z' },
  ],
  insights: {
    lesson: nb(98.1, 96.8),
    commute: nb(97.7, 96.8),
    clocked_out: nb(98.9, 97.8),
    on_leave: 2,
    absent: 5,
    incidents: { now: 0, before: 1 },
    health_reports: 0,
  },
  comms: { parents: 28, teachers: 5, announcement: 'Attendance update' },
};

const API = 'http://localhost:8288';

describe('the Attendance page on the API', () => {
  const d = attendanceDesign(PAGE, API);
  const at = d.attendance;

  it('shows a dash, not 0%, on a day with no register and nobody through the gate', () => {
    const quiet = attendanceDesign(
      {
        ...PAGE,
        students: { total: 9, present: 0, late: 0, absent: 0 },
        teachers: { total: 5, on_time: 0, late: 0, absent: 0, on_leave: 0 },
        grades: [{ grade: 'Senior 1', enrolled: 9, present: 0, late: 0, absent: 0 }],
        trend: [...PAGE.trend.slice(0, 4), { date: '2026-03-10', students: null, teachers: null }],
      },
      API,
    );
    expect(quiet.attendance.stats.slice(0, 2).map((s) => [s.sub, s.short])).toEqual([
      ['No register yet', 'No register yet'],
      ['No arrivals yet', 'No arrivals yet'],
    ]);
    expect(quiet.attendance.overview.rate).toBe('—');
    expect(quiet.allGrades[0].rate).toBe('—');
    expect(quiet.attendance.trend.students.at(-1)).toBeNull();
    // The average leaves the quiet day out.
    expect(quiet.legend[0]).toBe('Students (Avg. 94.8%)');
  });

  it('names the day as the design does', () => {
    expect(dayLabel('2026-03-10')).toBe('Tue, Mar 10, 2026');
    expect(at.date).toBe(attendance.date);
    expect(d.dates).toEqual([
      { label: 'Tue, Mar 10, 2026', day: '2026-03-10' },
      { label: 'Mon, Mar 9, 2026', day: '2026-03-09' },
    ]);
  });

  it('draws the six tiles with the design figures and words', () => {
    expect(at.stats.map(({ value, label, sub, short, icon, tone }) => ({ value, label, sub, short, icon, tone }))).toEqual(
      attendance.stats.map(({ value, label, sub, short, icon, tone }) => ({ value, label, sub, short, icon, tone })),
    );
    expect(at.overview).toEqual(attendance.overview);
  });

  it('charts the five weeks and averages them for the legend', () => {
    expect(at.trend.labels).toEqual(attendance.trend.labels);
    expect(at.trend.students).toEqual([94.4, 94.9, 95.2, 94.6, 94.6]);
    expect(at.trend.teachers).toEqual(attendance.trend.teachers);
    expect(d.legend).toEqual(['Students (Avg. 94.7%)', 'Teachers (Avg. 97.7%)']);
  });

  it('shows punctuality, teachers, the gate, alerts, insights and the notices as the design does', () => {
    expect(at.punctuality).toEqual(attendance.punctuality);
    expect(at.teachers).toEqual(attendance.teachers);
    expect(at.gate).toEqual(attendance.gate);
    expect(at.alerts).toEqual(attendance.alerts);
    expect(at.insights).toEqual(attendance.insights);
    expect(at.comms).toEqual(attendance.comms);
  });

  it('lists the first six grades, with every grade when asked', () => {
    expect(at.byClass.map((g) => [g.grade, g.rate])).toEqual([
      ['Primary 4', '96.3%'],
      ['Primary 5', '94.6%'],
      ['Primary 6', '94.8%'],
      ['Primary 7', '96.5%'],
      ['Senior 1', '94.5%'],
      ['Senior 2', '93.5%'],
    ]);
    expect(d.allGrades).toHaveLength(7);
    expect(d.allGrades[6]).toEqual({ grade: 'Senior 3', enrolled: 6, present: 0, late: 0, absent: 0, rate: '—' });
  });

  it('shows the latest scans in Kampala time with their faces', () => {
    expect(at.live.map(({ name, detail, time, status }) => ({ name, detail, time, status }))).toEqual([
      { name: 'Daniel Okello', detail: 'Primary 4A • Student', time: '7:18 AM', status: 'In' },
      { name: 'Mr. James Otim', detail: 'Mathematics Teacher', time: '7:16 AM', status: 'In' },
      { name: 'Grace Akol', detail: 'Primary 4A • Student', time: '7:15 AM', status: 'Late' },
    ]);
    expect(at.live[0].avatar).toEqual({ uri: `${API}/api/v1/media/a/?sig=1` });
    expect(at.live[1].avatar).toBeNull();
  });

  it('keeps the first four alerts for the card and every alert for View All', () => {
    const many = attendanceDesign({ ...PAGE, alerts: [...PAGE.alerts, { ...PAGE.alerts[0], title: 'A fifth alert' }] }, API);
    expect(many.attendance.alerts).toHaveLength(4);
    expect(many.allAlerts.map((a) => a.title)).toContain('A fifth alert');
  });

  it("lists each teacher's day for View All", () => {
    expect(d.staff).toEqual([
      { name: 'Mr. James Otim', status: 'On time', time: '7:16 AM', tone: 'green' },
      { name: 'Mr. Henry Ochan', status: 'Not in yet', time: '', tone: 'red' },
      { name: 'Mrs. Nambooze', status: 'On leave', time: '', tone: 'grey' },
      { name: 'Ms. Late', status: 'Late', time: '8:05 AM', tone: 'orange' },
    ]);
  });

  it("reports the day's figures, grades and teachers, and no learner by name", () => {
    const report = attendanceCsv(d);
    expect(report).toContain('Attendance report\nDay,"Tue, Mar 10, 2026"\n');
    expect(report).toContain('Students present,1181');
    expect(report).toContain('Gate Check-in Rate,99.2%');
    expect(report).toContain('Senior 3,6,0,0,0,—');
    expect(report).toContain('Mr. Henry Ochan,Not in yet,');
    expect(report).not.toContain('Daniel Okello');
  });

  it('reads no sample: the scanner has no queue of its own', () => {
    expect(at.scanQueue).toEqual([]);
  });

  it('says plainly when a rate has nothing behind it and when things got worse', () => {
    const worse = attendanceDesign(
      {
        ...PAGE,
        students: { total: 0, present: 0, late: 0, absent: 0 },
        gate_rate: nb(null, null),
        punctuality: { students: nb(90, 95.5), teachers: nb(null, 97) },
        insights: { ...PAGE.insights, incidents: { now: 2, before: 0 }, health_reports: 1 },
        comms: { parents: 0, teachers: 0, announcement: null },
      },
      API,
    ).attendance;
    expect(worse.stats[0].sub).toBe('No register yet');
    expect(worse.stats[5].value).toBe('—');
    expect(worse.punctuality[0]).toMatchObject({ pct: 90, delta: '↓ -5.5%' });
    expect(worse.punctuality[1]).toMatchObject({ pct: 0, delta: '' });
    expect(worse.insights[4]).toMatchObject({ value: '2 Incidents', delta: '↑ 2 more' });
    expect(worse.insights[5]).toMatchObject({ value: '1 Reports', delta: 'Follow up' });
    expect(worse.comms[2].body).toBe('None sent today');
  });
});
