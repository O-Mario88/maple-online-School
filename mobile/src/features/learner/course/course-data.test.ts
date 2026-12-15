import type { components } from '@/lib/api/schema';

import { courseFromApi, levelName } from './course-data';

type Api = components['schemas']['LearnerCourse'];

const lesson = (id: number, title: string, seconds: number, done: boolean) => ({ id, title, seconds, done });

const api: Api = {
  id: 12,
  title: 'Fractions and Decimals',
  subject: 'Mathematics',
  level: 'P7',
  photos: { hero: '/api/v1/site/assets/course/hero.png', hero_phone: null, lessons: ['/api/v1/site/assets/course/l1.png', '/api/v1/site/assets/course/l2.png'] },
  modules: [
    { topic: 1, name: 'Understanding Fractions', outcomes: [], lessons: [lesson(1, 'Understanding Fractions', 0, true)] },
    {
      topic: 2,
      name: 'Equivalent Fractions',
      outcomes: ['Be able to find equivalent fractions'],
      lessons: [lesson(2, 'What are Equivalent Fractions?', 720, true), lesson(3, 'Finding Equivalent Fractions', 900, false), lesson(4, 'Practice', 0, false)],
    },
    { topic: 3, name: 'Decimals', outcomes: [], lessons: [] },
  ],
};

describe('a learner’s course from the API', () => {
  test('the class level reads as the design writes it', () => {
    expect(levelName('P7')).toBe('Primary 7');
    expect(levelName('S2')).toBe('Senior 2');
    expect(levelName('Baby Class')).toBe('Baby Class');
  });

  test('the course: its title, level, progress and the stats Maple can count', () => {
    const c = courseFromApi(api, 'http://api.test');
    expect(c.title).toBe('Fractions and Decimals');
    expect(c.level).toBe('Primary 7');
    expect(c.progress).toBeCloseTo(2 / 4);
    expect(c.hero).toEqual({ uri: 'http://api.test/api/v1/site/assets/course/hero.png' });
    expect(c.heroPhone).toEqual(c.hero);
    expect(c.stats.map((s) => [s.label, s.value])).toEqual([
      ['Lessons', '4'],
      ['Total time', '27m'],
    ]);
    expect(c.progressBreakdown).toEqual({ completed: 2, inProgress: null, notStarted: 2 });
    expect([c.resources, c.badges, c.squad]).toEqual([[], [], null]);
  });

  test('the topics are the modules, each with its share of lessons done', () => {
    const c = courseFromApi(api, '');
    expect(c.modules.map((m) => [m.n, m.title, m.progress])).toEqual([
      [1, 'Understanding Fractions', 1],
      [2, 'Equivalent Fractions', 1 / 3],
      [3, 'Decimals', 0],
    ]);
  });

  test('the module open is the one the learner is on, with its lessons in order', () => {
    const c = courseFromApi(api, '');
    expect(c.open).toBe(2);
    expect(c.current.title).toBe('Module 2: Equivalent Fractions');
    expect(c.current.outcomes).toEqual(['Be able to find equivalent fractions']);
    expect(c.current.lessons.map((l) => [l.id, l.title, l.kind, l.length, l.status])).toEqual([
      [2, '1. What are Equivalent Fractions?', 'Video lesson', '12 min', 'done'],
      [3, '2. Finding Equivalent Fractions', 'Video lesson', '15 min', 'current'],
      [4, '3. Practice', 'Lesson', '', 'todo'],
    ]);
    expect(c.current.lessons[0].thumb).toEqual({ uri: '/api/v1/site/assets/course/l1.png' });
    expect(c.current.lessons[2].thumb).toEqual(c.current.lessons[0].thumb);
    expect(c.next).toBe(3);
  });

  test('another module opens when the learner picks it', () => {
    const c = courseFromApi(api, '', 3);
    expect(c.current.title).toBe('Module 3: Decimals');
    expect(c.current.lessons).toEqual([]);
    expect(c.next).toBe(3);
  });

  test('only the learner’s next lesson asks them to continue, whichever module is open', () => {
    const later = { ...api, modules: [...api.modules.slice(0, 2), { ...api.modules[2], lessons: [lesson(5, 'Tenths', 0, false)] }] };
    expect(courseFromApi(later, '', 3).current.lessons.map((l) => l.status)).toEqual(['todo']);
    expect(courseFromApi(later, '', 2).current.lessons.map((l) => l.status)).toEqual(['done', 'current', 'todo']);
  });

  test('a course with every lesson done, no lessons or no pictures', () => {
    const done = courseFromApi({ ...api, modules: [{ ...api.modules[0] }] }, '');
    expect([done.open, done.next, done.progress]).toEqual([1, null, 1]);
    const empty = courseFromApi({ ...api, photos: { hero: null, hero_phone: null, lessons: [] }, modules: [] }, '');
    expect([empty.progress, empty.modules, empty.hero, empty.stats.map((s) => s.label)]).toEqual([0, [], null, ['Lessons']]);
  });
});
