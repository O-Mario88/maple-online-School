import { iconArt } from '@/components/picture';
import type { components } from '@/lib/api/schema';

import { completedText, courseFromApi, endsIn, fileMeta, lessonHref, levelName, moduleOf } from './course-data';

type Api = components['schemas']['LearnerCourse'];

const lesson = (id: number, title: string, seconds: number, done: boolean, watched = done ? seconds : 0) => ({
  id,
  title,
  kind: 'video' as const,
  questions: null,
  domain: null,
  seconds,
  watched,
  done,
  started: !done && watched > 0,
});
const mod = (topic: number, name: string, lessons: Api['modules'][number]['lessons'], outcomes: string[] = []) => ({
  topic,
  name,
  icon: null,
  description: '',
  skills: [],
  outcomes,
  resources: [],
  lessons,
});
const noPhotos = { hero: null, hero_phone: null, lessons: [] };

const api: Api = {
  id: 12,
  title: 'Fractions and Decimals',
  subject: 'Mathematics',
  level: 'P7',
  description: '',
  ends_on: null,
  class_average: null,
  cohort: { learners: 1, squad: null, joined: false, members: 0, faces: [] },
  badges: [],
  photos: { ...noPhotos, hero: '/api/v1/site/assets/course/hero.png', lessons: ['/api/v1/site/assets/course/l1.png', '/api/v1/site/assets/course/l2.png'] },
  modules: [
    mod(1, 'Understanding Fractions', [lesson(1, 'Understanding Fractions', 0, true)]),
    mod(2, 'Equivalent Fractions', [lesson(2, 'What are Equivalent Fractions?', 720, true), lesson(3, 'Finding Equivalent Fractions', 900, false), lesson(4, 'Practice', 0, false)], [
      'Be able to find equivalent fractions',
    ]),
    mod(3, 'Decimals', []),
  ],
};

describe('a course a teacher published', () => {
  const module = api.modules[1];
  const taught: Api = {
    ...api,
    modules: [
      {
        ...module,
        resources: [
          { id: 'file-7', url: '/api/v1/teacher-course-files/7/?sig=x', title: 'Worksheet.pdf', kind: 'document', content_type: 'application/pdf', size_bytes: 2048 },
          { id: 'link-3', url: 'https://example.org/chart', title: 'Chart', kind: 'document', content_type: '', size_bytes: 0 },
        ],
      },
    ],
  };

  test('its lessons open as the course’s, not as a class’s', () => {
    const c = courseFromApi(taught, 'http://api.test', undefined, new Date(), 9);
    expect(c.current.lessons.map((l) => lessonHref(l.id, l.course))[0]).toEqual({ pathname: '/learn/lesson', params: { id: '2', course: '9' } });
    expect(lessonHref(2)).toEqual({ pathname: '/learn/lesson', params: { id: '2' } });
    expect(lessonHref(undefined)).toBe('/learn/lesson');
  });

  test('its files and links open where the teacher keeps them', () => {
    const [file, link] = courseFromApi(taught, 'http://api.test').resources;
    expect(file).toMatchObject({ url: 'http://api.test/api/v1/teacher-course-files/7/?sig=x', meta: 'PDF • 2 KB' });
    expect(link).toMatchObject({ url: 'https://example.org/chart', meta: 'Link' });
  });
});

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
    // The share of the recordings watched: 720 of 1620 seconds.
    expect(c.progress).toBeCloseTo(720 / 1620);
    expect(c.hero).toEqual({ uri: 'http://api.test/api/v1/site/assets/course/hero.png' });
    expect(c.heroPhone).toEqual(c.hero);
    expect(c.stats.map((s) => [s.label, s.value])).toEqual([
      ['Lessons', '4'],
      ['Total time', '27m'],
    ]);
    expect(c.progressBreakdown).toEqual({ completed: 2, inProgress: 0, notStarted: 2 });
    expect([c.resources, c.badges, c.squad]).toEqual([[], [], null]);
  });

  test('the topics are the modules, each with its share watched (or done, without recordings)', () => {
    const c = courseFromApi(api, '');
    expect(c.modules.map((m) => [m.n, m.title, m.progress])).toEqual([
      [1, 'Understanding Fractions', 1],
      [2, 'Equivalent Fractions', 720 / 1620],
      [3, 'Decimals', 0],
    ]);
  });

  test('the class’s details: description, average, end, guide, files, practice, squad and badges', () => {
    const two = api.modules[1];
    const full: Api = {
      ...api,
      description: 'Fractions in real life.',
      class_average: 75,
      ends_on: '2027-01-27',
      cohort: { learners: 12, squad: 'fractions-cohort', joined: false, members: 13, faces: ['/f1.png', '/f2.png'] },
      badges: [{ title: 'Lesson Streak', detail: '3 days', icon: { name: 'bolt', tone: 'amber' } }],
      modules: [
        api.modules[0],
        {
          ...two,
          icon: { name: 'percent', tone: 'blue' },
          description: 'Find equivalent fractions.',
          skills: ['computation'],
          resources: [{ id: 'a1', title: 'Module Notes', kind: 'notes', content_type: 'application/pdf', size_bytes: 2 << 20 }],
          lessons: [
            two.lessons[0],
            lesson(3, 'Finding Equivalent Fractions', 900, false, 480),
            { ...lesson(4, 'Practice', 0, false), kind: 'practice' as const, questions: 10, domain: 'values' as const },
          ],
        },
        api.modules[2],
      ],
    };
    const c = courseFromApi(full, '', undefined, new Date(2026, 11, 16));
    expect(c.sub).toBe('Fractions in real life.');
    expect(c.subjectIcon).toEqual(iconArt('calculator', 'blue'));
    expect(c.stats.map((s) => [s.label, s.value])).toEqual([
      ['Lessons', '4'],
      ['Total time', '27m'],
      ['Class average', '75%'],
      ['6 weeks', 'Ends in'],
    ]);
    expect(c.stats[2].icon).toEqual(iconArt('trophy', 'amber'));
    expect(c.progress).toBeCloseTo((720 + 480) / 1620);
    expect(c.progressBreakdown).toEqual({ completed: 2, inProgress: 1, notStarted: 1 });
    expect(c.modules[1].icon).toEqual(iconArt('percent', 'blue'));
    expect(c.modules[0].icon).toEqual(iconArt('layers', 'blue'));
    expect([c.current.sub, c.current.skills]).toEqual(['Find equivalent fractions.', ['computation']]);
    expect(c.current.lessons[2]).toMatchObject({ kind: 'Practice', length: '10 questions', domain: 'values' });
    expect(c.resources).toEqual([{ id: 'a1', title: 'Module Notes', meta: 'PDF • 2 MB', icon: iconArt('doc', 'red') }]);
    expect(c.squad).toEqual({ learners: 12, faces: [{ uri: '/f1.png' }, { uri: '/f2.png' }], more: 11, slug: 'fractions-cohort', joined: false });
    expect(c.badges).toEqual([{ title: 'Lesson Streak', detail: '3 days', icon: iconArt('bolt', 'amber') }]);
  });

  test('the time left and a file’s line read as the design writes them', () => {
    const today = new Date(2026, 11, 16);
    expect(endsIn('2027-01-27', today)).toBe('6 weeks');
    expect(endsIn('2026-12-19', today)).toBe('3 days');
    expect(endsIn('2026-12-17', today)).toBe('1 day');
    expect(fileMeta('application/pdf', 4 << 20)).toBe('PDF • 4 MB');
    expect(fileMeta('text/plain', 300)).toBe('File • 1 KB');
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
    const empty = courseFromApi({ ...api, photos: noPhotos, modules: [] }, '');
    expect([empty.progress, empty.modules, empty.hero, empty.stats.map((s) => s.label)]).toEqual([0, [], null, ['Lessons']]);
  });
});

test('counts the lessons completed in plain words', () => {
  expect(completedText(1)).toBe('1 lesson completed');
  expect(completedText(4)).toBe('4 lessons completed');
  expect(completedText(0)).toBe('0 lessons completed');
});

test('the module a lesson is in is the one to open when the learner comes back from it', () => {
  const api = { modules: [{ lessons: [{ id: 4 }] }, { lessons: [{ id: 7 }, { id: 9 }] }] } as never;
  expect([moduleOf(api, 9), moduleOf(api, 4), moduleOf(api, 100), moduleOf(api, undefined)]).toEqual([2, 1, undefined, undefined]);
});
