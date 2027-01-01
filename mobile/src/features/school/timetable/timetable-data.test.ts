import { SUBJECT_TONE as designTones } from '@/mock/school-admin';

import {
  clock12,
  conflictFromApi,
  daysFromWeek,
  dayToOpen,
  FREE_PERIOD,
  gradeName,
  lessonFromApi,
  rangeOfWeek,
  shiftWeek,
  shortClass,
  SUBJECT_TONE,
  slotsFromApi,
  substituteFromApi,
  substitutesNote,
  termParts,
  unscheduledFromApi,
  weekName,
} from './timetable-data';

const ref = (id: number, name: string) => ({ id, name });
const lesson = (id: number, day: number, start: string, end: string, subject: string | null, label = '', teacher = 'Mr. J. Ochieng', room = 'Room 1', cls = 'Primary 4A') => ({
  id,
  class: ref(5, cls),
  day,
  start,
  end,
  subject: subject ? ref(id + 100, subject) : null,
  teacher: teacher ? ref(id + 200, teacher) : null,
  room: room ? ref(id + 300, room) : null,
  label,
  cover: null,
});

describe('the timetable page on the API', () => {
  it('says why no substitute is listed, and nothing while they load or when some are', () => {
    const none = { picked: true, loading: false, error: null, found: 0 };
    expect(substitutesNote({ ...none, picked: false })).toBe('Pick a lesson, then find a substitute for it.');
    expect(substitutesNote({ ...none, error: new Error('That lesson has already been. Choose a date from today on.') })).toBe('That lesson has already been. Choose a date from today on.');
    expect(substitutesNote(none)).toBe('No teacher is free for the whole of this lesson.');
    expect(substitutesNote({ ...none, loading: true })).toBe('');
    expect(substitutesNote({ ...none, found: 2 })).toBe('');
  });

  it('writes times as the design does, without the 24-hour clock', () => {
    expect(clock12('08:00')).toBe('8:00');
    expect(clock12('12:20')).toBe('12:20');
    expect(clock12('13:40')).toBe('1:40');
  });

  it('shows a lesson under the design’s subject, keeping the school’s own name when it differs', () => {
    expect(lessonFromApi(lesson(1, 0, '08:00', '08:40', 'Mathematics'))).toEqual({ subject: 'Mathematics', label: undefined, room: 'Room 1', teacher: 'Mr. J. Ochieng' });
    expect(lessonFromApi(lesson(2, 0, '08:00', '08:40', 'Information and Communication Technology', 'ICT')).subject).toBe('ICT');
    expect(lessonFromApi(lesson(3, 0, '08:00', '08:40', 'Art and Design', 'Art & Craft'))).toMatchObject({ subject: 'Art', label: 'Art & Craft' });
    expect(lessonFromApi(lesson(4, 0, '08:00', '08:40', 'Physical Education', 'Physical Education'))).toMatchObject({ subject: 'P.E.', label: 'Physical Education' });
    expect(lessonFromApi(lesson(5, 0, '08:00', '08:40', null, 'Guidance'))).toMatchObject({ subject: 'Guidance', label: undefined });
    expect(lessonFromApi(lesson(6, 0, '08:00', '08:40', 'Integrated Science', '', '', ''))).toEqual({ subject: 'Science', label: undefined, room: '—', teacher: '—' });
  });

  it('lays the class’s week on the school day, with breaks and free periods', () => {
    const periods = [
      { start: '08:00', end: '08:40', label: '' },
      { start: '10:00', end: '10:20', label: 'Break' },
      { start: '13:00', end: '13:40', label: '' },
    ];
    const { slots, ids } = slotsFromApi(periods, [lesson(7, 0, '08:00', '08:40', 'English'), lesson(8, 4, '13:00', '13:40', 'Music')]);
    expect(slots.map((s) => s.time)).toEqual(['8:00 – 8:40', '10:00 – 10:20', '1:00 – 1:40']);
    expect(slots[1]).toEqual({ time: '10:00 – 10:20', label: 'Break' });
    const first = slots[0] as { lessons: readonly { subject: string }[] };
    expect(first.lessons).toHaveLength(5);
    expect(first.lessons[0].subject).toBe('English');
    expect(first.lessons[1]).toEqual(FREE_PERIOD);
    expect(ids[0]).toEqual([7, null, null, null, null]);
    expect(ids[2][4]).toBe(8);
  });

  it('names the week as the design does', () => {
    const week = { start: '2026-03-09', days: ['09', '10', '11', '12', '13'].map((d, i) => ({ date: `2026-03-${d}`, dow: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'][i] })) };
    expect(rangeOfWeek(week)).toBe('Mar 9 – Mar 13, 2026');
    expect(daysFromWeek(week)[2]).toEqual({ dow: 'Wed', date: 'Mar 11' });
    // The phone shows one day at a time: today's, or Monday's when today is not in the week.
    expect(dayToOpen(week, new Date(2026, 2, 13, 9))).toBe(4);
    expect(dayToOpen(week, new Date(2026, 2, 14, 9))).toBe(0);
    expect(dayToOpen(week, new Date(2026, 2, 18, 9))).toBe(0);
  });

  it('says what is left to schedule, what collides and who can cover', () => {
    expect(unscheduledFromApi({ subject: ref(1, 'Art and Design'), label: 'Art', periods: 2 }, 'Primary 4A')).toEqual({ subject: 'Art', label: 'Art', cls: 'Primary 4A', periods: '2 periods/week' });
    expect(unscheduledFromApi({ subject: null, label: 'Computing', periods: 1 }, 'Primary 4A')).toMatchObject({ subject: 'Library', label: 'Computing', periods: '1 period/week' });

    const p5b = lesson(9, 2, '10:20', '11:00', 'Integrated Science', 'Science', 'Mr. P. Otim', 'Lab 1', 'Primary 5B');
    const p4a = lesson(10, 2, '10:20', '11:00', 'Integrated Science', 'Science', 'Mr. P. Otim', 'Lab 1', 'Primary 4A');
    expect(conflictFromApi({ kind: 'teacher', lesson: p5b, with: p4a })).toEqual({ title: 'Mr. P. Otim is double-booked', body: 'Wed 10:20 – Science for P4A and P5B, both in Lab 1' });
    expect(conflictFromApi({ kind: 'learners', lesson: p5b, with: p4a }).title).toBe('P4A and P5B share learners');
    const room = conflictFromApi({ kind: 'room', lesson: { ...p5b, teacher: ref(1, 'Mrs. P. Nambi'), subject: ref(2, 'Music'), label: '' }, with: p4a });
    expect(room).toEqual({ title: 'Lab 1 is double-booked', body: 'Wed 10:20 – Science for P4A and Music for P5B, both in Lab 1' });

    expect(substituteFromApi({ teacher: ref(3, 'Mr. D. Kato'), subjects: ['ICT', 'Mathematics'], free: { start: '08:00', end: '09:20' } }, 0)).toEqual({ name: 'Mr. D. Kato', subjects: 'ICT, Mathematics', free: 'Free Mon 8:00 – 9:20' });
  });

  it('reads classes and terms the way the design’s pickers show them', () => {
    expect(shortClass('Primary 4A')).toBe('P4A');
    expect(shortClass('Senior 2 East')).toBe('S2 East');
    expect(gradeName('P4')).toBe('Primary 4');
    expect(gradeName('S3')).toBe('Senior 3');
    expect(termParts({ name: 'Term 3 2026', start: '2026-09-01' })).toEqual({ term: 'Term 3', year: '2026' });
    expect(termParts({ name: 'This term', start: '2027-01-10' })).toEqual({ term: 'This term', year: '2027' });
  });
});

describe('moving between weeks', () => {
  it('shifts a week’s Monday by whole weeks, across months and years', () => {
    expect(shiftWeek('2026-12-14', 1)).toBe('2026-12-21');
    expect(shiftWeek('2026-12-28', 1)).toBe('2027-01-04');
    expect(shiftWeek('2026-03-02', -1)).toBe('2026-02-23');
  });
  it('names a week by how far it is from this one, as the phone’s picker does', () => {
    expect(weekName('2026-12-14', '2026-12-14')).toBe('This Week');
    expect(weekName('2026-12-21', '2026-12-14')).toBe('Next Week');
    expect(weekName('2026-12-07', '2026-12-14')).toBe('Last Week');
    expect(weekName('2027-01-04', '2026-12-14')).toBe('Week of Jan 4');
  });
});

describe('the subjects’ colours', () => {
  it('are the design’s own', () => {
    expect(SUBJECT_TONE).toEqual(designTones);
  });
});
