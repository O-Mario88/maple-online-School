import { outcomeText } from './outcome-text';

test('an outcome shows its syllabus code but never Maple’s own record name', () => {
  expect(outcomeText({ code: 'LO 1.2', description: 'Work out simple interest.' })).toBe('LO 1.2  Work out simple interest.');
  expect(outcomeText({ code: 's1-math-13-b', description: 'Compare prices.' })).toBe('Compare prices.');
  expect(outcomeText({ code: '', description: 'Compare prices.' })).toBe('Compare prices.');
});
