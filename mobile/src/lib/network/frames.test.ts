import { iconArt } from '@/components/picture';

import { FEED_FRAMES, feedHome, seeAllHref, SPACE_FRAMES } from './frames';

const person = { name: 'Ms. Achieng S.', role: 'Teacher', avatar: iconArt('person', 'slate') };
const counts = (home: ReturnType<typeof feedHome>) => home.nav.flatMap((s) => s.items).filter((i) => i.count != null).map((i) => [i.key, i.count]);

describe('page frames', () => {
  it("keep the design's sample counts when the page has no real ones", () => {
    expect(counts(feedHome(FEED_FRAMES.learner, { person, posts: [], right: [] }))).toEqual([['messages', 3]]);
  });

  it('show only real counts once a real build passes them', () => {
    expect(counts(feedHome(FEED_FRAMES.learner, { person, posts: [], right: [], counts: {} }))).toEqual([]);
    expect(counts(feedHome(SPACE_FRAMES.teacher, { person, posts: [], right: [], counts: { qa: 4 } }))).toEqual([['qa', 4]]);
  });

  it("put the teacher's classes row on the teacher space", () => {
    const strip = { title: 'My Classes', link: 'View All', items: [{ title: 'P5 Science', sub: 'Primary 5', icon: 'people' as const }] };
    expect(feedHome(SPACE_FRAMES.teacher, { person, posts: [], right: [], strip }).strip).toEqual(strip);
    expect(SPACE_FRAMES.school.hero.lead).toBe('Showcase · Enrol ·');
  });

  it('never routes parents, teachers, or school admins to forbidden learner-only /learn/* pages', () => {
    const forbiddenLearnerOnly = (href: string) =>
      href.startsWith('/learn/') && !href.startsWith('/learn/live') && !href.startsWith('/learn/library');
    for (const frame of [FEED_FRAMES.parent, FEED_FRAMES.school, FEED_FRAMES.teacher, SPACE_FRAMES.teacher, SPACE_FRAMES.school]) {
      const items = frame.nav.flatMap((s) => s.items);
      expect(items.filter((i) => forbiddenLearnerOnly(i.href))).toEqual([]);
      expect(items.some((i) => i.href === '/')).toBe(true);
    }
  });
});

describe("the teacher's network links (institution teacher proposal, 15 Dec 2026)", () => {
  const links = (frame: (typeof FEED_FRAMES)['teacher']) => Object.fromEntries(frame.nav.flatMap((s) => s.items).map((i) => [i.label, i.href]));

  it('My Classes opens the class hub and Assignments the assignments hub, not a new assignment', () => {
    expect(links(SPACE_FRAMES.teacher)['My Classes']).toBe('/teach/class-spaces');
    expect(links(SPACE_FRAMES.teacher)['Projects & Assignments']).toBe('/teach/assignments');
    expect(links(FEED_FRAMES.teacher)['My Classes']).toBe('/teach/class-spaces');
    expect(links(FEED_FRAMES.teacher).Assignments).toBe('/teach/assignments');
  });

  it("never sends staff to the learners' school browser for opportunities", () => {
    expect(links(SPACE_FRAMES.teacher)['Teaching Opportunities']).not.toBe('/learn/schools');
    expect(links(FEED_FRAMES.teacher).Opportunities).not.toBe('/learn/schools');
  });
});

// D-42: a right-hand card's "See all" opens a page the viewer's account may use.
describe('where a feed card\'s See all goes', () => {
  it('is the learner\'s school list, and each other role\'s own School Network space', () => {
    expect(seeAllHref('learner')).toBe('/learn/schools');
    expect(seeAllHref('teacher')).toBe('/network/teaching');
    expect(seeAllHref('school')).toBe('/network/school');
    expect(seeAllHref('parent')).toBe('/network/learning');
  });

  it('is in each role\'s own menu, so the account may open it', () => {
    for (const role of ['learner', 'teacher', 'school', 'parent'] as const) {
      const hrefs = FEED_FRAMES[role].nav.flatMap((g) => g.items.map((i) => i.href));
      expect(hrefs).toContain(seeAllHref(role));
    }
  });
});
