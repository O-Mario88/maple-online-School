import {
  activitiesOnDay,
  activityProblem,
  blankActivity,
  classesLine,
  clock12,
  dateLine,
  dateProblem,
  matchLearners,
  meetingLine,
  recordedLine,
  kindLine,
  learnerEmptyLine,
  meetsLine,
  patronsLine,
  programmeRows,
  recordProblem,
  unplacedLine,
  unrecordedLine,
  wordFor,
  wordsLine,
  type CoActivity,
  type CoProgramme,
} from './cocurricular';

const club: CoActivity = {
  id: 7,
  kind: 'club',
  club_area: 'environment',
  name: 'Environment Club',
  description: '',
  meeting_day: 3,
  start_time: '14:55',
  end_time: '16:30',
  classes: [
    { id: 27, name: 'S1' },
    { id: 28, name: 'S2' },
  ],
  patrons: [{ id: 4, name: 'Grace Namata' }],
  members_count: 18,
};

describe('how an activity reads', () => {
  test('times read on a twelve-hour clock', () => {
    expect(clock12('14:55')).toBe('2:55 pm');
    expect(clock12('09:05')).toBe('9:05 am');
    expect(clock12('12:00')).toBe('12:00 pm');
    expect(clock12('')).toBe('');
  });

  test('when it meets: the day and the time, the time alone, or none', () => {
    expect(meetsLine(club)).toBe('Wednesdays, 2:55 – 4:30 pm');
    expect(meetsLine({ ...club, meeting_day: null })).toBe('2:55 – 4:30 pm');
    expect(meetsLine({ ...club, meeting_day: null, start_time: '', end_time: '' })).toBe('No set time');
  });

  test('its kind, with a club’s area', () => {
    expect(kindLine(club)).toBe('Club · Environment and sustainability');
    expect(kindLine({ ...club, kind: 'field_visit', club_area: null })).toBe('Field visit');
  });

  test('the classes it is open to, or every class', () => {
    expect(classesLine(club.classes)).toBe('S1, S2');
    expect(classesLine([])).toBe('Every class');
  });
});

const programme: CoProgramme = {
  school_id: 1,
  school_name: 'Kampala High',
  school_level: 'secondary',
  block: { start: '14:55', end: '16:30' },
  kinds: [],
  club_areas: [],
  classes: [],
  staff: [],
  activities: [club],
  learners_count: 120,
  unplaced: [{ id: 9, name: 'Brian Okello', class_name: 'S2' }],
};

test('the Academics table has a row per activity', () => {
  expect(programmeRows(programme)).toEqual([['1', 'Environment Club', 'Club · Environment and sustainability', 'S1, S2', 'Wednesdays, 2:55 – 4:30 pm', 'Grace Namata', '18']]);
});

test('how many learners belong to no activity', () => {
  expect(unplacedLine(programme)).toBe('1 of 120 learners belongs to no activity yet.');
  expect(unplacedLine({ ...programme, unplaced: [] })).toBe('Every learner belongs to at least one activity.');
  expect(unplacedLine({ ...programme, learners_count: 0, unplaced: [] })).toBe('The school has no learners yet.');
});

describe('what the programme form refuses before it is sent', () => {
  const ok = { ...blankActivity(programme), kind: 'club' as const, club_area: 'academic', name: 'Maths Club', patron_ids: [4] };

  test('a new activity starts in the timetable’s block', () => {
    expect(blankActivity(programme)).toMatchObject({ start_time: '14:55', end_time: '16:30', meeting_day: null });
    expect(blankActivity({ ...programme, block: null })).toMatchObject({ start_time: '', end_time: '' });
  });

  test('accepts a complete activity', () => {
    expect(activityProblem(ok)).toBeNull();
  });

  test.each([
    ['no name', { name: ' ' }, 'Give the activity a name.'],
    ['a club without an area', { club_area: '' }, 'Choose the club’s area.'],
    ['no patron', { patron_ids: [] }, 'Choose at least one patron.'],
    ['an end before the start', { end_time: '14:00' }, 'The end time must come after the start.'],
    ['a time that is not one', { start_time: '2.55' }, 'Give times as hours and minutes, such as 14:55.'],
    ['a day without a time', { meeting_day: 2, start_time: '', end_time: '' }, 'Give the time it meets on that day.'],
  ])('refuses %s', (_, change, message) => {
    expect(activityProblem({ ...ok, ...change })).toBe(message);
  });
});

describe('a member’s record', () => {
  const areas = [
    { key: 'attendance', label: 'Attendance and punctuality', optional: false, options: [{ value: 'excellent', label: 'Excellent' }] },
    { key: 'leadership', label: 'Leadership', optional: true, options: [{ value: 'strong', label: 'Strong' }] },
  ];

  test('each area takes one of its own words; leadership may be left out', () => {
    expect(recordProblem(areas, { attendance: 'excellent' }, '')).toBeNull();
    expect(recordProblem(areas, {}, '')).toBe('Describe attendance and punctuality.');
    expect(recordProblem(areas, { attendance: 'excellent' }, 'x'.repeat(601))).toBe('Keep the comment to 600 characters.');
  });

  test('the words shown for a stored value', () => {
    expect(wordFor(areas, 'attendance', 'excellent')).toBe('Excellent');
    expect(wordFor(areas, 'leadership', null)).toBe('—');
  });
});

test('the timetable shows each day the activities that meet on it, in time order', () => {
  const early = { ...club, id: 8, name: 'Debating Society', kind: 'debate' as const, club_area: null, start_time: '14:00', end_time: '15:00' };
  const p = { ...programme, activities: [club, early, { ...club, id: 9, meeting_day: null }] };
  // The timetable counts Monday as 0; the programme counts it as 1.
  expect(activitiesOnDay(p, 2).map((a) => a.id)).toEqual([8, 7]);
  expect(activitiesOnDay(p, 0)).toEqual([]);
});

describe('what a patron keeps', () => {
  const member = (id: number, recorded: boolean) => ({ id, name: `Learner ${id}`, class_name: 'S1', consent: false, meetings_attended: 0, record: recorded ? ({} as never) : null });

  test('a date reads as the day, month and year', () => {
    expect(dateLine('2026-11-04')).toBe('Wed 4 Nov 2026');
    expect(dateLine('not a date')).toBe('not a date');
  });

  test('a date must be a real day written year first', () => {
    expect(dateProblem('2026-11-04')).toBeNull();
    expect(dateProblem('4/11/2026')).toBe('Give the date as year, month and day, such as 2026-11-04.');
    expect(dateProblem('2026-02-30')).toBe('Give the date as year, month and day, such as 2026-11-04.');
  });

  test('a meeting reads with how many members came', () => {
    const members = [member(1, false), member(2, false), member(3, false)];
    expect(meetingLine({ date: '2026-11-04', present_ids: [1, 3] }, members)).toBe('Wed 4 Nov 2026 · 2 of 3 present');
  });

  test('the term record counts the members described so far', () => {
    expect(recordedLine([member(1, true), member(2, false)])).toBe('1 of 2 members described this term');
    expect(recordedLine([])).toBe('No members yet');
  });

  test('a learner is found by name or class, a few at a time', () => {
    const pool = [
      { id: 1, name: 'Amina Nakato', class_name: 'S1' },
      { id: 2, name: 'Brian Okello', class_name: 'S2' },
      { id: 3, name: 'Akello Ruth', class_name: 'S2' },
    ];
    expect(matchLearners(pool, 'ak', 5).map((l) => l.id)).toEqual([1, 3]);
    expect(matchLearners(pool, 's2', 1).map((l) => l.id)).toEqual([2]);
    expect(matchLearners(pool, '  ', 5)).toEqual([]);
  });
});

describe('the record a learner, a parent and a report card read (N8b)', () => {
  test('patrons read as a short list', () => {
    expect(patronsLine([])).toBe('');
    expect(patronsLine([{ name: 'Sarah N.' }])).toBe('Patron: Sarah N.');
    expect(patronsLine([{ name: 'A' }, { name: 'B' }, { name: 'C' }])).toBe('Patrons: A, B and C');
  });

  test("a term's words read area by area, with no score", () => {
    const words = [
      { area: 'attendance', label: 'Attendance', word: 'Excellent' },
      { area: 'teamwork', label: 'Teamwork', word: 'Outstanding' },
    ];
    expect(wordsLine(words)).toBe('Attendance: Excellent · Teamwork: Outstanding');
    expect(wordsLine([])).toBe('');
  });

  test('an empty record tells a learner how to join and a parent where it comes from', () => {
    expect(learnerEmptyLine({ canJoin: true, name: 'Amina', open: 2 })).toBe('You belong to no activity yet. Join one open to your class below.');
    expect(learnerEmptyLine({ canJoin: true, name: 'Amina', open: 0 })).toBe('You belong to no activity yet. Your school’s patrons add learners to their activities.');
    expect(learnerEmptyLine({ canJoin: false, name: 'Amina', open: 0 })).toBe('Amina belongs to no activity yet.');
  });

  test('before publishing, a leader sees who has no record this term', () => {
    expect(unrecordedLine({ term_id: null, learners: [] })).toBeNull();
    expect(unrecordedLine({ term_id: 4, learners: [] })).toBe('Every learner with a report card this term has a co-curricular record.');
    const learners = [
      { id: 1, name: 'A', placed: true },
      { id: 2, name: 'B', placed: false },
      { id: 3, name: 'C', placed: false },
    ];
    expect(unrecordedLine({ term_id: 4, learners })).toBe('3 learners with a report card have no co-curricular record this term; 2 of them belong to no activity.');
    expect(unrecordedLine({ term_id: 4, learners: [learners[0]] })).toBe('1 learner with a report card has no co-curricular record this term.');
  });
});
