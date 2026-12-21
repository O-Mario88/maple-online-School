import { adaptLessons, attendeeRows, lessonRow, type LessonsInput, periodName, reportRows } from './lessons';

const figures = {
  scheduled: 0, upcoming: 0, cancelled: 0, missed: 0, now: 0, waiting: 0, unmarked: 0, completed: 0,
  held: { done: 0, of: 0 }, on_time: { done: 0, of: 0 }, attendance: { done: 0, of: 0 }, learners_on_time: { done: 0, of: 0 },
};

const lesson = {
  id: 7, title: 'Quadratic Equations', class: { id: 9, name: 'Mathematics' }, teacher: { id: 51, name: 'Ms. Achieng' }, subject: 'Mathematics',
  starts_at: '2026-12-21T05:40:00Z', minutes: 40, state: 'held' as const, teacher_joined_at: '2026-12-21T05:52:00Z', late_minutes: 12, expected: 4, attended: 3, late: 1, register: true, recorded_seconds: 0,
};

const page: LessonsInput = {
  school: 'Kampala Hill School', period: 'week', back: 0, start: '2026-12-21', end: '2026-12-27', term: 'Term 3 2026',
  totals: { ...figures, scheduled: 9, upcoming: 2, missed: 1, now: 1, waiting: 1, unmarked: 2, held: { done: 5, of: 6 }, completed: 3, on_time: { done: 3, of: 4 }, attendance: { done: 30, of: 40 }, learners_on_time: { done: 27, of: 30 } },
  trend: [{ start: '2026-12-21', held: 5, missed: 1, attendance: { done: 30, of: 40 } }, { start: '2026-12-22', held: 0, missed: 0, attendance: { done: 0, of: 0 } }],
  teachers: [
    { id: 51, name: 'Ms. Achieng', photo_url: '', classes: [{ id: 9, name: 'Mathematics' }, { id: 10, name: 'Physics' }], ...figures, scheduled: 4, missed: 1, held: { done: 3, of: 4 }, on_time: { done: 2, of: 3 }, attendance: { done: 9, of: 12 } },
    { id: 9, name: 'Mr. Kato', photo_url: '', classes: [{ id: 4, name: 'Primary 6 Mathematics' }], ...figures },
  ],
  classes: [{ id: 9, name: 'Mathematics' }], lessons: [lesson], count: 21, page: 2, page_size: 20,
};

const topics = (id: number, done: number, of: number) => ({ class: { id }, topics: { done, of } });
const delivery = { classes: [topics(9, 5, 20), topics(10, 3, 12), topics(4, 0, 0)] };

describe('the school’s Lessons page', () => {
  it('says how lessons are going in five figures, with a dash where nothing was counted', () => {
    const { kpis } = adaptLessons(page, delivery);
    expect(kpis.map((k) => [k.key, k.value, k.line])).toEqual([
      ['held', '83%', '5 of 6 due, 3 completed'],
      ['missed', '1', 'Ended without the teacher'],
      ['on-time', '75%', '3 of 4 opened within 5 minutes'],
      ['attendance', '75%', '30 of 40 expected learners'],
      ['learners', '90%', '27 of 30 who came were on time'],
    ]);
    const empty = adaptLessons({ ...page, totals: figures }, undefined).kpis;
    expect(empty.map((k) => k.value)).toEqual(['–', '0', '–', '–', '–']);
    expect(empty.find((k) => k.key === 'on-time')?.line).toBe('No arrival times yet');
  });

  it('asks for registers only of the lessons that have ended', () => {
    const registers = adaptLessons(page, undefined).gauges.find((g) => g.label === 'Registers taken');
    expect(registers).toMatchObject({ value: '50%', line: '2 of 4 held lessons that ended' });
  });

  it('adds up each teacher’s topics across their classes, and says who scheduled nothing', () => {
    const [achieng, kato] = adaptLessons(page, delivery).teachers;
    expect(achieng).toMatchObject({ classes: 'Mathematics, Physics', held: '3 of 4', missed: 1, onTime: '2 of 3', attendance: '75%', topics: '8 of 32', idle: false });
    expect(kato).toMatchObject({ held: '–', topics: '–', idle: true });
    // Until the coverage has loaded, or when it can't be read, it isn't shown as nothing taught.
    expect(adaptLessons(page, undefined).teachers[0].topics).toBe('–');
  });

  it('names a class once, however many of a teacher’s classes share the name', () => {
    const [teacher] = page.teachers;
    const twice = { ...page, teachers: [{ ...teacher, classes: [{ id: 1, name: 'O-Level Science' }, { id: 2, name: 'O-Level Science' }] }] };
    expect(adaptLessons(twice, undefined).teachers[0].classes).toBe('O-Level Science');
  });

  it('names a lesson’s state, its teacher’s arrival and who came', () => {
    expect(lessonRow(lesson)).toMatchObject({ when: 'Mon 21 Dec, 08:40', state: { label: 'Held', tone: 'purple' }, arrival: '08:52, 12 min late', late: true, learners: '3 of 4' });
    expect(lessonRow({ ...lesson, state: 'missed', teacher_joined_at: null, late_minutes: 0, attended: 0, register: false })).toMatchObject({ state: { label: 'Missed', tone: 'red' }, arrival: 'Didn’t come', learners: '–' });
    expect(lessonRow({ ...lesson, teacher_joined_at: null, late_minutes: 0 }).arrival).toBe('Time not recorded');
    expect(lessonRow({ ...lesson, attended: 0, register: false }).learners).toBe('Register not taken');
    expect(lessonRow({ ...lesson, state: 'live', attended: 0, register: false }).learners).toBe('None yet');
    expect(lessonRow({ ...lesson, state: 'waiting', teacher_joined_at: null, late_minutes: 0 }).arrival).toBe('Not here yet');
    expect(lessonRow({ ...lesson, state: 'upcoming', teacher_joined_at: null, late_minutes: 0 }).arrival).toBe('–');
  });

  it('says which lessons their recordings completed, and what the others still lack', () => {
    expect(lessonRow(lesson).recording).toBe('Not posted yet');
    expect(lessonRow({ ...lesson, recorded_seconds: 1799 }).recording).toBe('29 min posted, under 30');
    expect(lessonRow({ ...lesson, state: 'completed', recorded_seconds: 2400 })).toMatchObject({ state: { label: 'Completed', tone: 'green' }, recording: '40 min posted', learners: '3 of 4' });
    // One marked complete before its recording had to say so.
    expect(lessonRow({ ...lesson, state: 'completed' }).recording).toBe('Length not recorded');
    expect(lessonRow({ ...lesson, state: 'missed' }).recording).toBe('–');
    expect(reportRows([{ ...lesson, state: 'completed', recorded_seconds: 2400 }])[1].at(-1)).toBe('40');
  });

  it('names the dates it covers', () => {
    expect(periodName(page)).toBe('This week · 21–27 Dec 2026');
    expect(periodName({ ...page, back: 1, start: '2026-12-14', end: '2026-12-20' })).toBe('14–20 Dec 2026');
    expect(periodName({ ...page, start: '2026-12-28', end: '2027-01-03' })).toBe('This week · 28 Dec 2026 – 3 Jan 2027');
    expect(periodName({ ...page, period: 'day', start: '2026-12-21', end: '2026-12-21' })).toBe('Today · 21 Dec 2026');
    expect(periodName({ ...page, period: 'month', start: '2026-12-01', end: '2026-12-31' })).toBe('This month · December 2026');
    expect(periodName({ ...page, period: 'term', start: '2026-10-22', end: '2027-01-20' })).toBe('Term 3 2026 · 22 Oct 2026 – 20 Jan 2027');
  });

  it('saves every lesson with what the page shows about it', () => {
    const [head, row] = reportRows([lesson]);
    expect(head).toContain('Teacher opened the room');
    expect(row).toEqual(['21 Dec 2026', '08:40', 'Quadratic Equations', 'Mathematics', 'Ms. Achieng', 'Held', '08:52', '12', '3', '4', '1', '']);
  });

  it('says how each learner’s attendance is known', () => {
    const rows = attendeeRows([
      { id: 1, name: 'Amina', status: 'late', marked: true, joined_at: null },
      { id: 2, name: 'Brian', status: 'absent', marked: false, joined_at: null },
      { id: 3, name: 'Grace', status: 'present', marked: false, joined_at: '2026-12-21T05:41:00Z' },
    ]);
    expect(rows.map((r) => [r.label, r.line])).toEqual([
      ['Late', 'On the register'],
      ['Absent', 'Didn’t open the room'],
      ['Present', 'Joined 08:41'],
    ]);
  });
});
