import type { LiveSession } from '@/lib/lessons/live';

import { classroomFromSession, roomOpening, sessionIdOf } from './live-classroom';

const START = '2026-12-08T10:00:00Z';
const session = (over: Partial<LiveSession> = {}): LiveSession => ({
  id: 41,
  meeting_link: '',
  replay_url: null,
  recorded_lesson: null,
  provider: 'google_meet',
  scheduled_start: START,
  duration_minutes: 60,
  capacity: 40,
  enrolled_count: 23,
  status: 'scheduled',
  artifact_sync_status: 'none',
  ended_at: null,
  lesson: 7,
  title: 'Ratios and rates',
  short_title: '',
  description: 'Bring your exercise book.',
  hostName: 'Sarah Kimani',
  level: 'S3',
  period: null,
  subject: 'Mathematics',
  ...over,
});
const at = (iso: string) => new Date(iso);

describe('the live classroom from a live session', () => {
  it('reads the room’s facts from the session', () => {
    const room = classroomFromSession(session(), at('2026-12-08T10:20:00Z'));
    expect(room).toMatchObject({ title: 'Ratios and rates', board: 'Mathematics', students: 23, teacher: 'Sarah Kimani', notes: 'Bring your exercise book.' });
    expect(room.lengthSeconds).toBe(3600);
  });

  it('runs the clock from the start while the class is on', () => {
    const room = classroomFromSession(session(), at('2026-12-08T10:20:00Z'));
    expect(room).toMatchObject({ state: 'join', live: true, startSeconds: 1200 });
  });

  it('lets a learner join early without calling it live', () => {
    const room = classroomFromSession(session(), at('2026-12-08T09:50:00Z'));
    expect(room).toMatchObject({ state: 'join', live: false, startSeconds: 0 });
  });

  it('waits before the room opens, and says when it starts', () => {
    const room = classroomFromSession(session(), at('2026-12-08T08:00:00Z'));
    expect(room).toMatchObject({ state: 'wait', live: false });
    expect(room.startsAt).toBe(START);
  });

  it('ends after its length, and offers the replay when there is one', () => {
    expect(classroomFromSession(session(), at('2026-12-08T11:30:00Z'))).toMatchObject({ state: 'ended', live: false });
    expect(classroomFromSession(session({ replay_url: 'https://example.test/r' }), at('2026-12-08T11:30:00Z'))).toMatchObject({ state: 'replay', replay: 'https://example.test/r' });
  });

  it('says a cancelled class is cancelled', () => {
    expect(classroomFromSession(session({ status: 'cancelled' }), at('2026-12-08T10:20:00Z'))).toMatchObject({ state: 'cancelled', live: false });
  });

  it('leaves out notes the teacher didn’t write', () => {
    expect(classroomFromSession(session({ description: '  ' }), at('2026-12-08T10:20:00Z')).notes).toBeNull();
  });
});

describe('the session a classroom address names', () => {
  it('takes a whole number, and nothing else', () => {
    expect(sessionIdOf('41')).toBe(41);
    expect(sessionIdOf('p7-maths-revision-bootcamp')).toBeNull();
    expect(sessionIdOf('4.1')).toBeNull();
    expect(sessionIdOf('0')).toBeNull();
    expect(sessionIdOf(undefined)).toBeNull();
  });
});

describe('opening the live room', () => {
  it('opens on the whiteboard with the data saver on in low-data mode, and on the teacher otherwise', () => {
    expect(roomOpening(true)).toEqual({ whiteboard: true, saver: true });
    expect(roomOpening(false)).toEqual({ whiteboard: false, saver: false });
  });
});
