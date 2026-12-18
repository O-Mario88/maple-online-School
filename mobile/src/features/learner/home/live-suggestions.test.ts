import { suggestLiveLessons } from './live-suggestions';

const NOW = new Date('2026-12-15T07:00:00Z');
const open = (id: number, startsInHours: number, saved = false) => ({
  id,
  title: `Class ${id}`,
  short_title: '',
  subject: 'Mathematics',
  kind: 'class' as const,
  host: 1,
  host_name: 'Sarah N.',
  photo_url: null,
  domain: null,
  starts_at: new Date(NOW.getTime() + startsInHours * 3_600_000).toISOString(),
  ends_at: new Date(NOW.getTime() + (startsInHours + 1) * 3_600_000).toISOString(),
  saved,
  board: '',
  level: '',
  class_photo_url: null,
  learners: 0,
  watching: 0,
});

describe('suggestLiveLessons', () => {
  test('suggests the soonest open live lessons the learner has not registered for, three at most', () => {
    const got = suggestLiveLessons([open(1, 50), open(2, 3), open(3, 5, true), open(4, -2), open(5, 24), open(6, 30), open(7, 200)], NOW);
    expect(got.map((c) => c.id)).toEqual([2, 5, 6]);
    expect(got[0]).toMatchObject({ title: 'Class 2', host: 'Sarah N.', subject: 'Mathematics' });
    expect(got[0].when).toMatch(/\d/);
  });

  test('suggests nothing when every lesson is registered or past', () => {
    expect(suggestLiveLessons([open(1, 4, true), open(2, -5)], NOW)).toEqual([]);
  });
});
