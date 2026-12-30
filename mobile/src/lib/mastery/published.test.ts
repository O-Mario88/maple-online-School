import { publishedWords } from './collaborative';

test('the toast says what reached the learner and the parent, and never claims more', () => {
  expect(publishedWords('Amy', { study: 'Set “Sets” (3 questions) on Sets.', not_set: '', parent_told: true })).toBe(
    "In Amy's My Plan: Set “Sets” (3 questions) on Sets. Their parent was sent the summary.",
  );
  const nothing = publishedWords('Amy', { study: '', not_set: 'No gap has shown.', parent_told: false });
  expect(nothing).toContain('Nothing was set for Amy: No gap has shown.');
  expect(nothing).toContain('No parent was written to.');
});
