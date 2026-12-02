import { COMPASS_SECTIONS, liveSections } from './sections';

describe('Career Compass sections', () => {
  test('a sample build shows every section of the design', () => {
    expect(liveSections(true).map((s) => s.key)).toEqual(COMPASS_SECTIONS.map((s) => s.key));
  });

  test('a real build leaves out the sections Maple has no service for yet', () => {
    const keys = liveSections(false).map((s) => s.key);
    expect(keys).toEqual(['home', 'interests', 'explorer', 'scholarships', 'events']);
    // Counselors, universities and programs (and the planner that plans them) and communities wait.
    for (const held of ['counselor', 'programs', 'applications', 'communities']) expect(keys).not.toContain(held);
  });
});
