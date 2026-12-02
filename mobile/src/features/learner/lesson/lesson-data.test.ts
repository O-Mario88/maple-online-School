/**
 * A class lesson as the lesson page's design draws it: its title, class and topic, its recording to play or
 * its live class to join. Chapters, a transcript, video qualities and a quick check have no record in Maple
 * yet, so a real build has none and the page hides them.
 */
import type { components } from '@/lib/api/schema';

import { lessonFromApi, pickLesson } from './lesson-data';

type Lesson = components['schemas']['Lesson'];
type Recording = components['schemas']['LessonRecording'];
type LiveSession = components['schemas']['LiveSession'];

const lesson = (over: Partial<Lesson> = {}): Lesson => ({
  id: 3,
  title: 'Completing the square',
  access_mode: 'published',
  scheduled_at: new Date(2026, 10, 30, 9, 0).toISOString(),
  published_at: null,
  created_at: new Date(2026, 10, 1).toISOString(),
  parent_class: 1,
  topic: 4,
  class_title: 'S4 Mathematics',
  topic_name: 'Quadratic equations',
  ...over,
});

const recording = (over: Partial<Recording> = {}): Recording => ({
  id: 1,
  url: 'https://video.example/3.mp4',
  duration: 1500,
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
  subject: 'Mathematics',
  ...over,
});

describe('a class lesson on the lesson page', () => {
  test('its title, with its class and topic under it', () => {
    const p = lessonFromApi({ lesson: lesson(), recordings: [], sessions: [] });
    expect(p.title).toBe('Completing the square');
    expect(p.detail).toBe('S4 Mathematics · Quadratic equations');
  });

  test('a lesson with no topic shows only its class', () => {
    expect(lessonFromApi({ lesson: lesson({ topic: null, topic_name: '' }), recordings: [], sessions: [] }).detail).toBe('S4 Mathematics');
  });

  test('the newest recording plays, at its length', () => {
    const recordings = [recording(), recording({ id: 2, url: 'https://video.example/3b.mp4', duration: 1800, created_at: new Date(2026, 10, 30, 11, 0).toISOString() })];
    const p = lessonFromApi({ lesson: lesson(), recordings, sessions: [] });
    expect(p.play).toEqual({ kind: 'recording', url: 'https://video.example/3b.mp4', seconds: 1800 });
  });

  test("with no recording, the lesson's booked live class is joined instead", () => {
    const sessions = [session({ id: 8, lesson: 9 }), session()];
    expect(lessonFromApi({ lesson: lesson(), recordings: [], sessions }).play).toEqual({ kind: 'live', sessionId: 7, start: sessions[1].scheduled_start });
  });

  test('a cancelled or finished live class is not offered', () => {
    const sessions = [session({ status: 'cancelled' }), session({ id: 9, status: 'completed' })];
    expect(lessonFromApi({ lesson: lesson(), recordings: [], sessions }).play).toEqual({ kind: 'none' });
  });

  test('no chapters, transcript, qualities or quick check until Maple keeps them', () => {
    const p = lessonFromApi({ lesson: lesson(), recordings: [recording()], sessions: [] });
    expect(p.chapters).toEqual([]);
    expect(p.transcript).toEqual([]);
    expect(p.qualities).toEqual([]);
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
