import { iconArt } from '@/components/picture';

import { FEED_FRAMES, feedHome, SPACE_FRAMES } from './frames';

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
});
