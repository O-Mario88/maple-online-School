/**
 * The learner's Explore & Learn page from the API: Maple's catalogue for the learner's curriculum and the curricula
 * they study, their marks and their classes' live sessions, drawn with the design's cards. What Maple has no record of
 * is left out.
 */
import type { components } from '@/lib/api/schema';

import { exploreFromApi, localStamp } from './explore-data';

type Item = components['schemas']['LearnerCatalogueItem'];
type OpenClass = components['schemas']['OpenClass'];
type LiveSession = components['schemas']['LiveSession'];

const item = (over: Partial<Item>): Item => ({
  id: 1,
  slug: 'mathematics-complete-subject',
  kind: 'course',
  title: 'Mathematics Complete Subject',
  board: 'UNEB',
  country: 'Uganda',
  level: 'Upper secondary',
  subject: 'Mathematics',
  teacher: 'Mr. James Kato',
  teacher_photo_url: '/api/v1/site/assets/explore/teacher-1.jpg',
  photo_url: '/api/v1/site/assets/explore/explore-1.jpg',
  meta: 'UNEB • S4–S6',
  tint: 'navy',
  price_ugx: 0,
  was_ugx: null,
  popularity: 12,
  rating: 0,
  reviews: 0,
  has_page: true,
  curriculum: 'Uganda CBC',
  class_level: '',
  stage: '',
  size: null,
  learners: 0,
  added_on: null,
  progress: 0,
  assigned_by: '',
  teacher_course: null,
  ...over,
});

const UGANDA = { code: 'UG_CBC', name: 'Uganda CBC' };

const CATALOGUE: readonly Item[] = [
  item({}),
  item({ id: 2, slug: 'ple-past-papers', kind: 'paper', title: 'PLE Past Papers', meta: 'PLE', popularity: 10, rating: 4.7, reviews: 12 }),
  item({ id: 3, slug: 'english-literature', kind: 'live', title: 'English Literature Analysis', subject: 'English', popularity: 11, teacher_photo_url: null, photo_url: null }),
  item({ id: 4, slug: 'biology-bootcamp', kind: 'bootcamp', title: 'Biology Revision Bootcamp', subject: 'Biology', popularity: 4 }),
  item({ id: 5, slug: 'intro-python', kind: 'short', title: 'Introduction to Python', board: 'Any', subject: 'Computer Studies', popularity: 7, curriculum: '' }),
  item({ id: 6, slug: 'physics-basics', title: 'Physics for Beginners', board: 'Any', subject: 'Physics', popularity: 6, has_page: false, curriculum: '' }),
];

const NOW = new Date(2026, 9, 31, 10, 30);
const session = (over: Partial<LiveSession>): LiveSession => ({
  id: 7,
  meeting_link: '',
  replay_url: null,
  recorded_lesson: null,
  provider: 'google_meet',
  scheduled_start: new Date(2026, 9, 31, 10, 0).toISOString(),
  duration_minutes: 60,
  capacity: 40,
  enrolled_count: 18,
  status: 'scheduled',
  artifact_sync_status: 'none',
  ended_at: null,
  lesson: 3,
  title: 'Quadratic Equations',
  short_title: '',
  hostName: 'Mr. James Kato',
  level: 'S3',
  period: null,
  subject: 'Mathematics',
  ...over,
});

const page = (over: Partial<Parameters<typeof exploreFromApi>[0]> = {}) =>
  exploreFromApi({ catalogue: CATALOGUE, curricula: [UGANDA], stages: [], marks: [], sessions: [], openClasses: [], goals: [], livePhoto: null, now: NOW, base: 'http://api', ...over });

const openClass = (over: Partial<OpenClass>): OpenClass => ({
  id: 41,
  title: 'S3 Mathematics · Quadratic Equations (Period 2)',
  short_title: '',
  subject: 'Mathematics',
  kind: 'class',
  host: null,
  host_name: 'Mr. James Kato',
  photo_url: null,
  domain: null,
  starts_at: new Date(2026, 9, 31, 10, 0).toISOString(),
  ends_at: new Date(2026, 9, 31, 10, 40).toISOString(),
  saved: false,
  board: 'UNEB',
  level: 'S3',
  class_photo_url: '/api/v1/site/assets/explore/home-live-1.jpg',
  learners: 3,
  watching: 0,
  ...over,
});

describe('the catalogue as Explore cards', () => {
  test('subjects, past papers and live classes; short lessons wait for the shorts feed', () => {
    const p = page();
    expect(p.catalogue.map((c) => [c.id, c.kind])).toEqual([
      ['mathematics-complete-subject', 'Subjects'],
      ['ple-past-papers', 'Past Papers'],
      ['english-literature', 'Live Classes'],
      ['biology-bootcamp', 'Live Classes'],
      ['physics-basics', 'Subjects'],
    ]);
  });

  test("each card opens the offering's own page and carries its pictures from the API", () => {
    const [maths, , english] = page().catalogue;
    expect(maths.href).toEqual({ pathname: '/courses/[slug]', params: { slug: 'mathematics-complete-subject' } });
    expect(maths.photo).toEqual({ uri: 'http://api/api/v1/site/assets/explore/explore-1.jpg' });
    expect(maths.face).toEqual({ uri: 'http://api/api/v1/site/assets/explore/teacher-1.jpg' });
    expect(english.photo).toBeNull();
    expect(english.face).toBeNull();
  });

  test('an offering with no course page yet does not open', () => {
    expect(page().catalogue.find((c) => c.id === 'physics-basics')?.href).toBeNull();
  });

  test('the badge is what the catalogue says about it; no learner counts or sizes where the catalogue has none', () => {
    const [maths, papers] = page().catalogue;
    // Uganda's curriculum goes by its own name; UNEB is the body that examines it.
    expect(maths.badge).toBe('CBC • S4–S6');
    expect(papers.badge).toBe('UNEB • PLE');
    expect(maths.learners).toBeNull();
    expect(maths.size).toBeNull();
    expect(maths.lessons).toBeNull();
  });

  test("a past paper keeps the examining body's name on its badge", () => {
    const paper = page({ catalogue: [item({ kind: 'paper', slug: 'uce-maths', meta: 'UNEB • S4' })] }).catalogue[0];
    expect(paper.badge).toBe('UNEB • S4');
    expect(paper.curriculum).toBe('Uganda CBC');
  });

  test('a rating shows only once someone has reviewed it', () => {
    const [maths, papers] = page().catalogue;
    expect(maths.rating).toBe(0);
    expect(papers.rating).toBe(4.7);
  });

  test('nothing is started, assigned or new where the catalogue says nothing', () => {
    for (const c of page().catalogue) {
      expect(c.progress).toBe(0);
      expect(c.assignedBy).toBeUndefined();
      expect(c.added).toBeUndefined();
    }
  });
});

describe('curricula', () => {
  test('the chips are only the curricula the learner studies, as the server lists them', () => {
    expect(page().curricula).toEqual(['Uganda CBC']);
    expect(page({ curricula: [{ code: 'KE_KICD_CBE', name: 'Kenya CBE' }, UGANDA] }).curricula).toEqual(['Kenya CBE', 'Uganda CBC']);
  });

  test("the page is for the first, the curriculum the learner's context resolved to", () => {
    expect(page().myCurriculum).toBe('Uganda CBC');
    expect(page({ curricula: [{ code: 'KE_KICD_CBE', name: 'Kenya CBE' }, UGANDA] }).myCurriculum).toBe('Kenya CBE');
  });

  test("each card is its curriculum's, and one for any curriculum says so", () => {
    const cards = page().catalogue;
    expect(cards.find((c) => c.id === 'mathematics-complete-subject')?.curriculum).toBe('Uganda CBC');
    expect(cards.find((c) => c.id === 'physics-basics')?.curriculum).toBe('Any');
  });

  test('with no curriculum yet, no chips and only what is for any curriculum', () => {
    const p = page({ curricula: [] });
    expect(p.curricula).toEqual([]);
    expect(p.myCurriculum).toBe('Any');
  });
});

describe('what the learner is working to improve', () => {
  test("the catalogue's subjects in their lowest-marked classes, lowest first", () => {
    const marks = [
      { subject: 'S4 Mathematics', score: 81 },
      { subject: 'S4 English Language', score: 52 },
      { subject: 'S4 Physics', score: 64 },
      { subject: 'S4 Geography', score: 40 },
    ];
    expect(page({ marks }).weakest).toEqual(['English', 'Physics', 'Mathematics']);
  });
});

describe('categories and subjects', () => {
  test("the design's six categories, described for Uganda's curriculum", () => {
    expect(page().categories.map((c) => [c.kind, c.note, c.href])).toEqual([
      ['Subjects', 'CBC subjects by class', '/learn/subjects'],
      ['Past Papers', 'UNEB PLE, UCE & UACE', '/learn/past-papers'],
      ['Live Classes', '40-min CBC periods', '/learn/live'],
      ['Shorts', '60-sec topic recaps', '/learn/shorts'],
      ['Practice', 'Foundation & Applied', '/learn/paper'],
      ['Library', 'CBC books & notes', '/learn/library'],
    ]);
  });

  test("another curriculum's categories say nothing of Uganda's exams", () => {
    const notes = page({ curricula: [{ code: 'KE_KICD_CBE', name: 'Kenya CBE' }] }).categories.map((c) => c.note);
    expect(notes.join(' ')).not.toMatch(/UNEB|CBC/);
  });

  test("the catalogue's subjects, most offerings first, each with an icon", () => {
    const s = page().subjects;
    expect(s.map((x) => x.name)).toEqual(['Mathematics', 'Biology', 'English', 'Physics']);
    expect(s[0]).toEqual({ name: 'Mathematics', icon: 'chart', tone: 'blue' });
  });
});

describe("the learner's live classes", () => {
  test('scheduled sessions at their local start, with the teacher and the room to join', () => {
    const [s] = page({ sessions: [session({})], livePhoto: { uri: 'http://api/live.jpg' } }).sessions;
    expect(s).toEqual({
      id: '7',
      sessionId: 7,
      title: 'Quadratic Equations',
      subject: 'Mathematics',
      teacher: 'Mr. James Kato',
      start: '2026-10-31T10:00',
      minutes: 60,
      photo: { uri: 'http://api/live.jpg' },
      attendees: null,
    });
  });

  test('cancelled, finished and unscheduled sessions are left out', () => {
    const sessions = [session({ id: 1, status: 'cancelled' }), session({ id: 2, status: 'completed' }), session({ id: 3, scheduled_start: null })];
    expect(page({ sessions }).sessions).toEqual([]);
  });

  test("Maple's open classes for the curriculum, with their own picture", () => {
    const [s] = page({ openClasses: [openClass({})] }).sessions;
    expect(s).toEqual({
      id: 'open-41',
      openClassId: 41,
      title: 'S3 Mathematics · Quadratic Equations (Period 2)',
      subject: 'Mathematics',
      teacher: 'Mr. James Kato',
      start: '2026-10-31T10:00',
      minutes: 40,
      photo: { uri: 'http://api/api/v1/site/assets/explore/home-live-1.jpg' },
      attendees: null,
    });
  });

  test('an open class says how many learners are watching once anyone has joined its room', () => {
    expect(page({ openClasses: [openClass({ watching: 248 })] }).sessions[0].attendees).toBe(248);
    expect(page({ openClasses: [openClass({ watching: 0 })] }).sessions[0].attendees).toBeNull();
  });

  test("the learner's goals for the day, and reminders they can set", () => {
    const p = page({ goals: [{ id: 5, label: 'Complete 1 S3 CBC lesson', done: true }] });
    expect(p.goals).toEqual([{ id: '5', label: 'Complete 1 S3 CBC lesson', done: true }]);
    expect(p.canRemind).toBe(true);
    expect(p.NOW).toBe('2026-10-31T10:30');
  });
});

describe("the learner's Explore catalogue", () => {
  const s3 = item({
    id: 9, slug: 's3-maths', title: 'S3 Mathematics: Quadratic Equations & Functions', meta: 'S3', level: 'S3', class_level: 'S3',
    stage: 'Lower Secondary (S1–S4)', size: 36, learners: 12400, added_on: '2026-09-02', progress: 0.42, assigned_by: 'Mr. Daniel Ssempala', has_page: false,
  });
  const papers = item({ id: 10, slug: 'uce-chem', kind: 'paper', title: 'UNEB UCE Chemistry Past Papers', class_level: 'S4', stage: 'Lower Secondary (S1–S4)', size: 22, has_page: false });
  const practice = item({ id: 11, slug: 's3-practice', kind: 'practice', title: 'S3 Mathematics Foundation & Applied Exercises', class_level: 'S3', stage: 'Lower Secondary (S1–S4)', size: 400, has_page: false });
  const stages = ['Lower Secondary (S1–S4)', 'Primary (P4–P7 · Maple CBC)'];

  test("the chips are the curriculum's stages, the learner's own first, and their class is theirs", () => {
    const p = page({ catalogue: [s3], stages, myClass: 'S3' });
    expect(p.myClass).toBe('S3');
    expect(p.curricula).toEqual(stages);
    expect(p.myCurriculum).toBe('Lower Secondary (S1–S4)');
    expect(p.catalogue[0].curriculum).toBe('Lower Secondary (S1–S4)');
  });

  test("a teacher's course opens on the course page, whatever class it names", () => {
    const [c] = page({ catalogue: [item({ id: 42, slug: 'teacher-course-2', has_page: false, teacher_course: 2 })], stages }).catalogue;
    expect(c.href).toEqual({ pathname: '/learn/course', params: { course: '2' } });
  });

  test('a course for one class carries its class, size, learners, the day it came and how far the learner is', () => {
    const [c] = page({ catalogue: [s3], stages }).catalogue;
    expect(c).toMatchObject({ level: 'S3', badge: 'CBC • S3', size: '36 lessons', lessons: 36, learners: 12400, added: '2026-09-02', progress: 0.42, assignedBy: 'Mr. Daniel Ssempala' });
  });

  test('past papers and practice sets for a class keep the curriculum badge and count their papers and questions', () => {
    const [p, x] = page({ catalogue: [papers, practice], stages }).catalogue;
    expect([p.kind, p.badge, p.size, p.href]).toEqual(['Past Papers', 'CBC • S4', '22 papers', { pathname: '/learn/past-papers', params: { subject: 'Mathematics' } }]);
    expect([x.kind, x.badge, x.size, x.href]).toEqual(['Practice', 'CBC • S3', '400 questions', '/learn/paper']);
  });

  test('a subject course with no page of its own opens the subjects', () => {
    expect(page({ catalogue: [s3], stages }).catalogue[0].href).toBe('/learn/subjects');
  });

  test("a card for the learner's own class opens the subject it names, and its exercises for a practice set", () => {
    const studied = [{ key: 'class-7', slug: 'biology', name: 'Biology' }, { key: 'class-12', slug: 'mathematics', name: 'Mathematics' }];
    const at = (list: Parameters<typeof page>[0], i = 0) => page({ stages, myClass: 'S3', studied, ...list }).catalogue[i].href;
    expect(at({ catalogue: [s3] })).toEqual({ pathname: '/learn/subjects/[key]', params: { key: 'class-12' } });
    expect(at({ catalogue: [practice] })).toEqual({ pathname: '/learn/subjects/[key]', params: { key: 'class-12', tab: 'exercises' } });
    // A class they aren't in, or a subject they don't take, has no page of theirs to open.
    expect(at({ catalogue: [{ ...s3, class_level: 'S4' }] })).toBe('/learn/subjects');
    expect(at({ catalogue: [{ ...s3, subject: 'Physics' }] })).toBe('/learn/subjects');
  });

  test('an item for the whole curriculum shows under every stage', () => {
    expect(page({ catalogue: [item({})], stages }).catalogue[0].curriculum).toBe('Any');
  });
});

describe('local time stamps', () => {
  test('the local date and time to the minute', () => {
    expect(localStamp(new Date(2026, 0, 5, 9, 7))).toBe('2026-01-05T09:07');
  });
});
