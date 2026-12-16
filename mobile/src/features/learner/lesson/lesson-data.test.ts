/**
 * A class lesson as the lesson page's design draws it: the breadcrumb (subject and topic), its level and
 * length, its recording to play or live class to join, the topic's competencies as its objectives, the
 * teacher's notes, its details and the next lesson in the class. Progress, chapters, a transcript and a
 * quick check have no record in Maple yet, so a real build has none and the page hides them.
 */
import type { components } from '@/lib/api/schema';

import { type LessonSources, lessonFromApi, notesText, pickLesson } from './lesson-data';

type Lesson = components['schemas']['Lesson'];
type Recording = components['schemas']['LessonRecording'];
type LiveSession = components['schemas']['LiveSession'];
type Note = components['schemas']['LessonNote'];

const lesson = (over: Partial<Lesson> = {}): Lesson => ({
  id: 3,
  title: 'Completing the square',
  access_mode: 'published',
  scheduled_at: new Date(2026, 10, 30, 9, 0).toISOString(),
  published_at: new Date(2026, 11, 10, 8, 0).toISOString(),
  created_at: new Date(2026, 10, 1).toISOString(),
  parent_class: 1,
  topic: 4,
  class_title: 'S4 Mathematics',
  topic_name: 'Quadratic Expressions',
  ...over,
});

const recording = (over: Partial<Recording> = {}): Recording => ({
  id: 1,
  url: 'https://video.example/3.mp4',
  duration: 1080,
  created_at: new Date(2026, 10, 30, 10, 0).toISOString(),
  lesson: 3,
  ...over,
});

const session = (over: Partial<LiveSession> = {}): LiveSession => ({
  id: 7,
  meeting_link: '',
  replay_url: null,
  provider: 'google_meet',
  scheduled_start: new Date(2026, 11, 3, 9, 0).toISOString(),
  duration_minutes: 60,
  capacity: 40,
  enrolled_count: 18,
  status: 'scheduled',
  artifact_sync_status: 'none',
  lesson: 3,
  title: 'Completing the square',
  hostName: 'Mr. James Kato',
  level: 'S3',
  subject: 'Mathematics',
  ...over,
});

const note = (content_blocks: unknown): Note => ({ id: 1, content_blocks, created_at: '', updated_at: '', lesson: 3 });

const page = (over: Partial<LessonSources> = {}) =>
  lessonFromApi({
    lesson: lesson(),
    recordings: [recording()],
    sessions: [],
    topic: { name: 'Quadratic Expressions', class_level_name: 'S4' },
    subject: 'Mathematics',
    competencies: [{ description: 'Understand what completing the square means.' }, { description: 'Use the method to solve quadratic equations.' }],
    notes: [],
    lessons: [],
    ...over,
  });

describe('the lesson heading', () => {
  test('its title, with the subject and topic as the breadcrumb and the subject as its icon', () => {
    const p = page();
    expect(p.title).toBe('Completing the square');
    expect([p.subject, p.topic]).toEqual(['Mathematics', 'Quadratic Expressions']);
    expect(p.icon).toBe('calculator');
  });

  test("the topic's class level as its level, and the recording's length", () => {
    const p = page();
    expect(p.level).toBe('S4');
    expect(p.length).toBe('18:00');
  });

  test('a lesson with no topic keeps only what it has', () => {
    const p = page({ lesson: lesson({ topic: null, topic_name: '' }), topic: null, subject: null, competencies: [] });
    expect([p.subject, p.topic, p.level]).toEqual([null, null, null]);
    expect(p.icon).toBe('book');
    expect(p.objectives).toEqual([]);
  });

  test('no summary, strand or saving until Maple keeps them', () => {
    const p = page();
    expect(p.summary).toBeNull();
    expect(p.strand).toBeNull();
    expect(p.saveable).toBe(false);
  });
});

describe('the video', () => {
  test('the newest recording plays, at its length', () => {
    const recordings = [recording(), recording({ id: 2, url: 'https://video.example/3b.mp4', duration: 1800, created_at: new Date(2026, 10, 30, 11, 0).toISOString() })];
    const p = page({ recordings });
    expect(p.play).toEqual({ kind: 'recording', url: 'https://video.example/3b.mp4', seconds: 1800 });
    expect(p.length).toBe('30:00');
  });

  test("with no recording, the lesson's booked live class is joined instead, and there is no length", () => {
    const sessions = [session({ id: 8, lesson: 9 }), session()];
    const p = page({ recordings: [], sessions });
    expect(p.play).toEqual({ kind: 'live', sessionId: 7, start: sessions[1].scheduled_start });
    expect(p.length).toBeNull();
  });

  test('a cancelled or finished live class is not offered', () => {
    const sessions = [session({ status: 'cancelled' }), session({ id: 9, status: 'completed' })];
    expect(page({ recordings: [], sessions }).play).toEqual({ kind: 'none' });
  });
});

describe('what the lesson is about', () => {
  test("the topic's competencies are its learning objectives", () => {
    expect(page().objectives).toEqual(['Understand what completing the square means.', 'Use the method to solve quadratic equations.']);
  });

  test('its details: subject, topic, level, duration and when it was last updated', () => {
    expect(page().facts.map((f) => [f.label, f.value])).toEqual([
      ['Subject', 'Mathematics'],
      ['Topic', 'Quadratic Expressions'],
      ['Level', 'S4'],
      ['Duration', '18:00 min'],
      ['Last updated', '10 Dec 2026'],
    ]);
  });

  test('details it has no record of are left out', () => {
    const p = page({ recordings: [], topic: null, subject: null, lesson: lesson({ topic: null, topic_name: '', published_at: null }) });
    expect(p.facts.map((f) => f.label)).toEqual(['Last updated']);
  });
});

describe("the teacher's notes", () => {
  test('notes kept as a list of blocks, or as {blocks: [...]}, read as paragraphs', () => {
    expect(page({ notes: [note({ blocks: ['Half the middle number.', { text: 'Square it.' }] }), note(['Add it to both sides.'])] }).notes).toEqual([
      'Half the middle number.',
      'Square it.',
      'Add it to both sides.',
    ]);
  });

  test('anything else in a note is skipped', () => {
    expect(notesText({ title: 'x' })).toEqual([]);
    expect(notesText([42, null, { text: '  ' }, ' Keep this. '])).toEqual(['Keep this.']);
  });
});

describe('continue learning', () => {
  const at = (d: number) => new Date(2026, 11, d, 9, 0).toISOString();

  test('the next lesson in the same class, opening its own page', () => {
    const lessons = [
      lesson({ id: 3, scheduled_at: at(1) }),
      lesson({ id: 5, title: 'Solving Quadratic Equations', scheduled_at: at(4) }),
      lesson({ id: 4, title: 'Factorising', scheduled_at: at(2) }),
      lesson({ id: 9, title: 'Another class', parent_class: 2, scheduled_at: at(1) }),
    ];
    const p = page({ lesson: lesson({ id: 3, scheduled_at: at(1) }), lessons });
    expect(p.next).toEqual({ title: 'Factorising', detail: 'Next in: Quadratic Expressions', href: { pathname: '/learn/lesson', params: { id: '4' } } });
  });

  test('none after the last lesson of the class', () => {
    expect(page({ lessons: [lesson()] }).next).toBeNull();
  });
});

describe('what Maple keeps no record of yet', () => {
  test('no progress, chapters, transcript or quick check', () => {
    const p = page();
    expect(p.progress).toEqual([]);
    expect(p.chapters).toEqual([]);
    expect(p.transcript).toEqual([]);
    expect(p.check).toBeNull();
  });
});

describe('the lesson to open when none is named', () => {
  const now = new Date(2026, 11, 2, 12, 0);
  const at = (d: number) => new Date(2026, 11, d, 9, 0).toISOString();

  test('the most recent lesson that has happened', () => {
    const list = [lesson({ id: 1, scheduled_at: at(1) }), lesson({ id: 2, scheduled_at: at(2) }), lesson({ id: 3, scheduled_at: at(4) })];
    expect(pickLesson(list, now)?.id).toBe(2);
  });

  test('when none has happened yet, the next one', () => {
    const list = [lesson({ id: 5, scheduled_at: at(9) }), lesson({ id: 4, scheduled_at: at(5) })];
    expect(pickLesson(list, now)?.id).toBe(4);
  });

  test('none when there are no lessons', () => {
    expect(pickLesson([], now)).toBeUndefined();
  });
});
