import { learnerIdOf, viewedProgressHref } from './ViewedProgressScreen';

describe("the address of a learner's Skill Tree for their teacher or parent", () => {
  it('opens under Family for a parent and under Learners for a teacher, with the learner’s first name', () => {
    expect(viewedProgressHref('parent', 42, 'Daniel Okello')).toBe('/family/progress/42?name=Daniel');
    expect(viewedProgressHref('teacher', 7, 'Amina N.')).toBe('/learners/progress/7?name=Amina');
  });

  it('reads only a whole positive learner id from the address', () => {
    expect(learnerIdOf('42')).toBe(42);
    expect(learnerIdOf(['9'])).toBe(9);
    for (const bad of [undefined, '', '0', '-3', '4.5', '12abc', '01']) expect(learnerIdOf(bad)).toBeNull();
  });
});
