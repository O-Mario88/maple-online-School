import type { components } from '@/lib/api/schema';

import { hostFromApi, pickHostSession } from './host-data';
import { hostClock } from './host-frame';

type Console = components['schemas']['LiveHostConsole'];
type Session = components['schemas']['LiveSession'];

const session = (over: Partial<Session> = {}): Session =>
  ({
    id: 7,
    meeting_link: 'https://meet.example.org/abc',
    replay_url: null,
    provider: 'manual',
    provider_event_id: null,
    scheduled_start: '2026-12-15T10:00:00Z',
    duration_minutes: 60,
    capacity: 40,
    enrolled_count: 0,
    status: 'scheduled',
    artifact_sync_status: 'none',
    lesson: 3,
    title: 'Quadratic Equations',
    description: null,
    hostName: 'Sarah N.',
    subject: 'Mathematics',
    scheduledStart: '2026-12-15T10:00:00Z',
    durationMinutes: 60,
    enrolledCount: 0,
    ...over,
  }) as Session;

const learner = (id: number, joined = false, avatar: string | null = null) => ({ id, name: `Learner ${id}`, avatar, joined, video_off: false });

const console_ = (over: Partial<Console> = {}): Console => ({
  session: session(),
  class: '',
  level: 'S1',
  learners: [learner(1, true, '/api/v1/site/images/people/grace.jpg'), learner(2)],
  materials: [
    { id: 'a', title: 'Lesson Slides.pdf', kind: 'pdf', url: 'lessons/slides.pdf' },
    { id: 'b', title: 'Example.mp4', kind: 'video', url: 'https://cdn.example.org/v.mp4' },
    { id: 'c', title: 'Worksheet.docx', kind: 'other', url: 'lessons/w.docx' },
  ],
  ...over,
});

const NOW = new Date('2026-12-15T10:32:15Z');
const BASE = 'http://api.test';

describe('hostFromApi', () => {
  it('draws the session in the design: subject and level (for a class with no title), topic, the time since it started and its learners', () => {
    const h = hostFromApi(console_(), NOW, BASE);
    expect(h.course).toBe('Mathematics S1');
    expect(h.topic).toBe('Quadratic Equations');
    expect(h.elapsedSeconds).toBe(32 * 60 + 15);
    expect(h.studentsCount).toBe(1);
    expect(h.coTeachersCount).toBe(0);
    expect(h.studentTiles.map((t) => [t.name, t.micKnown])).toEqual([['Learner 1', false]]);
    expect(h.studentTiles[0].photo).toEqual({ uri: 'http://api.test/api/v1/site/images/people/grace.jpg' });
    expect(h.othersCount).toBe(0);
  });

  it('leaves the picture of a learner without one to their initials', () => {
    const h = hostFromApi(console_({ learners: [{ ...learner(1, true), avatar: null }] }), NOW, BASE);
    expect(h.studentTiles[0].photo).toBeUndefined();
  });

  it('leaves the parts that need a live-class service empty', () => {
    const h = hostFromApi(console_(), NOW, BASE);
    expect([h.teacherVideo, h.pdf, h.pulseQuiz, h.comprehension, h.breakoutRooms, h.chat]).toEqual([null, null, null, null, null, null]);
    expect(h.drawStudentId).toBeUndefined();
  });

  it('shows the lesson files in the design looks, each with where it opens', () => {
    const h = hostFromApi(console_(), NOW, BASE);
    expect(h.materials.map((m) => [m.title, m.kind, m.url])).toEqual([
      ['Lesson Slides.pdf', 'pdf', 'http://api.test/lessons/slides.pdf'],
      ['Example.mp4', 'video', 'https://cdn.example.org/v.mp4'],
      ['Worksheet.docx', 'pro', 'http://api.test/lessons/w.docx'],
    ]);
  });

  it('marks the learners whose family asked for their video to stay off', () => {
    const h = hostFromApi(console_({ learners: [{ ...learner(1, true), video_off: true }, learner(2, true)] }), NOW, BASE);
    expect(h.studentTiles.map((t) => Boolean(t.videoOff))).toEqual([true, false]);
  });

  it('puts eight learners on tiles and counts the rest', () => {
    const many = Array.from({ length: 11 }, (_, i) => learner(i + 1, true));
    const h = hostFromApi(console_({ learners: many }), NOW, BASE);
    expect(h.studentTiles).toHaveLength(8);
    expect(h.othersCount).toBe(3);
  });

  it("heads the console with the class's title, as the design names O-Level Mathematics", () => {
    expect(hostFromApi(console_({ class: 'O-Level Mathematics' }), NOW, BASE).course).toBe('O-Level Mathematics');
  });

  it('counts no time before the start, and drops an empty level', () => {
    const h = hostFromApi(console_({ level: '' }), new Date('2026-12-15T09:00:00Z'), BASE);
    expect(h.elapsedSeconds).toBe(0);
    expect(h.course).toBe('Mathematics');
  });
});

describe('hostClock', () => {
  const at = (iso: string, over: Partial<Session> = {}) => hostClock(hostFromApi(console_({ session: session(over) }), NOW, BASE).time!, Date.parse(iso));

  it('says LIVE only while the session runs', () => {
    expect(at('2026-12-15T09:50:00Z')).toEqual({ label: 'STARTS IN', seconds: 600 });
    expect(at('2026-12-15T10:32:15Z')).toEqual({ label: 'LIVE', seconds: 1935 });
    expect(at('2026-12-15T11:00:00Z')).toEqual({ label: 'ENDED', seconds: 3600 });
    expect(at('2026-12-15T10:20:00Z', { ended_at: '2026-12-15T10:15:00Z' }).label).toBe('ENDED');
  });
});

describe('pickHostSession', () => {
  const at = (id: number, start: string | null, status: Session['status'] = 'scheduled', minutes = 60) =>
    session({ id, scheduled_start: start, status, duration_minutes: minutes });

  it('takes the session running now, then the next one, then the latest', () => {
    const running = at(1, '2026-12-15T10:00:00Z');
    const next = at(2, '2026-12-16T10:00:00Z');
    const later = at(3, '2026-12-17T10:00:00Z');
    const past = at(4, '2026-12-01T10:00:00Z', 'completed');
    expect(pickHostSession([later, past, next, running], NOW)).toBe(1);
    expect(pickHostSession([later, past, next], NOW)).toBe(2);
    expect(pickHostSession([past, at(5, '2026-12-10T10:00:00Z', 'completed')], NOW)).toBe(5);
    expect(pickHostSession([at(6, '2026-12-15T10:00:00Z', 'cancelled')], NOW)).toBeNull();
    expect(pickHostSession([], NOW)).toBeNull();
    // A class its teacher ended early isn't running, whatever its time says.
    expect(pickHostSession([{ ...running, ended_at: '2026-12-15T10:05:00Z' }, next], NOW)).toBe(2);
  });
});
