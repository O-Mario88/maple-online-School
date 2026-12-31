import { classState, countLearners, firstFreeStart, planProblem, rangeLabel, startTimes, stillToCome } from './live-class';

const start = '2026-12-31T16:00:00+03:00';

test('a class says its hours once when both are morning or afternoon', () => {
  expect(rangeLabel('16:00', 60)).toBe('4:00 to 5:00 PM');
  expect(rangeLabel('11:30', 60)).toBe('11:30 AM to 12:30 PM');
});

test('the times to choose from keep the class’s own length and its present time', () => {
  const times = startTimes('16:05', 40);
  expect(times).toContainEqual({ key: '16:05', label: '4:05 to 4:45 PM' });
  expect(times).toContainEqual({ key: '10:00', label: '10:00 to 10:40 AM' });
  expect(times.map((t) => t.key)).toEqual([...times.map((t) => t.key)].sort());
});

test('a class is planned until it starts, then on, then over', () => {
  expect(classState(start, 60, new Date('2026-12-31T15:59:00+03:00'))).toBe('Planned');
  expect(classState(start, 60, new Date(start))).toBe('On now');
  expect(classState(start, 60, new Date('2026-12-31T17:00:00+03:00'))).toBe('Over');
});

test('learners are counted in words', () => {
  expect([0, 1, 3].map(countLearners)).toEqual(['0 learners', '1 learner', '3 learners']);
});

test('a time already gone by is not still to come', () => {
  const now = new Date('2026-12-31T15:00:00+03:00');
  expect(stillToCome(start, now)).toBe(true);
  expect(stillToCome('2026-12-31T15:00:00+03:00', now)).toBe(false);
});

test('a new session starts at the first free hour still to come', () => {
  const taken = [{ id: 'a', day: 3, start: 16, duration: 1, timeLabel: '', title: 'x', category: 'school' as const }];
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  expect(firstFreeStart(taken, days, 3, { day: 3, hour: 15.5 })).toEqual({ day: 3, start: 17 });
  expect(firstFreeStart(taken, days, 0, { day: 3, hour: 15.5 })).toEqual({ day: 3, start: 17 });
  // A week gone by has no free time left, and the design's sample week keeps its own hour.
  expect(firstFreeStart(taken, days, 2, { day: 7, hour: 0 })).toEqual({ day: 2, start: 11 });
  expect(firstFreeStart(taken, days, 2, undefined)).toEqual({ day: 2, start: 11 });
});

test('a class is planned once it has its class, title, time and link', () => {
  const ready = { classId: 5, title: 'Percentages', startsAt: start, link: 'https://teams.microsoft.com/l/x' };
  const now = new Date('2026-12-31T15:00:00+03:00');
  expect(planProblem(ready, now)).toBe('');
  expect(planProblem({ ...ready, classId: null }, now)).toBe('Choose the class it is for.');
  expect(planProblem({ ...ready, title: ' ' }, now)).toBe('Enter a session title first.');
  expect(planProblem({ ...ready, startsAt: '2026-12-31T09:00:00+03:00' }, now)).toBe('Choose a time that is still to come.');
  expect(planProblem({ ...ready, link: '' }, now)).toBe('Paste the link of your Google Meet, Zoom or Microsoft Teams meeting.');
});
