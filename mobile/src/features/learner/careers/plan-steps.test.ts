import { applicationSteps, sourceHref } from './plan-steps';

const program = { id: 'lake', title: 'Bachelor of Nursing', deadline: '2027-03-31' };
const TODAY = '2027-01-01';

test('the steps start a month and a fortnight before the deadline, and never before today', () => {
  expect(applicationSteps(program, [], TODAY).map((s) => s.due)).toEqual(['2027-03-03', '2027-03-17', '2027-03-31']);
  expect(applicationSteps({ ...program, deadline: '2027-01-10' }, [], TODAY).map((s) => s.due)).toEqual([TODAY, TODAY, '2027-01-10']);
});

test('once the deadline has passed, every day is the learner’s to choose', () => {
  expect(applicationSteps({ ...program, deadline: '2026-12-31' }, [], TODAY).map((s) => s.due)).toEqual(['', '', '']);
});

test('a step already in My Plan is marked, and the same words for another program are not it', () => {
  const step = { id: 'a1', text: 'Apply: Bachelor of Nursing', due: '2027-03-31', done: false };
  const planned = (id: string) => applicationSteps(program, [{ ...step, source: { kind: 'program', id } }], TODAY).map((s) => s.planned);
  expect(planned('lake')).toEqual([false, false, true]);
  expect(planned('north')).toEqual([false, false, false]);
});

test('a step the learner has reworded is still that step, and is not offered again', () => {
  const reworded = { id: 'a1', text: 'Send the form with Mum', due: '2027-03-31', done: false, source: { kind: 'program' as const, id: 'lake', step: 'Apply: Bachelor of Nursing' } };
  expect(applicationSteps(program, [reworded], TODAY).map((s) => s.planned)).toEqual([false, false, true]);
});

test('a step leads back to where it came from', () => {
  expect(sourceHref({ kind: 'program', id: 'lake' })).toBe('/learn/careers?tab=applications');
  expect(sourceHref({ kind: 'career', id: 'nurse' })).toBe('/learn/careers?tab=explorer');
});
