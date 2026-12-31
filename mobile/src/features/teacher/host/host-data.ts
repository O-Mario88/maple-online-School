/**
 * Maps the host console's API answer (GET /api/v1/live-sessions/live-session/{id}/host/) onto the shape the approved
 * Host design draws. Video, the shared PDF, chat, quizzes, comprehension and breakout rooms need a live-class service,
 * so they stay empty until one is connected.
 */
import { iconArt } from '@/components/picture';
import { Maple } from '@/constants/maple';
import type { components } from '@/lib/api/schema';

import { HOST_NAV, type HostMaterial, type HostPage } from './host-frame';

type Console = components['schemas']['LiveHostConsole'];
type Session = components['schemas']['LiveSession'];

/** The design's grid holds eight learners; the rest are counted on the last tile. */
const TILES = 8;

const LOOK: Record<Console['materials'][number]['kind'], { kind: HostMaterial['kind']; color: string }> = {
  pdf: { kind: 'pdf', color: Maple.error },
  video: { kind: 'video', color: Maple.blue },
  other: { kind: 'pro', color: Maple.warning },
};

const absolute = (url: string, base: string): string => (/^https?:\/\//.test(url) ? url : `${base.replace(/\/+$/, '')}/${url.replace(/^\/+/, '')}`);

export function hostFromApi(c: Console, now: Date, base: string): HostPage {
  const start = c.session.scheduled_start ? Date.parse(c.session.scheduled_start) : NaN;
  // Only who has come in is in the class; the rest of its register is on the Attendance page.
  const here = c.learners.filter((l) => l.joined);
  const elapsed = Number.isNaN(start) ? 0 : Math.max(0, Math.floor((now.getTime() - start) / 1000));
  return {
    sessionId: String(c.session.id),
    course: c.class || [c.session.subject, c.level].filter(Boolean).join(' '),
    topic: c.session.title,
    elapsedSeconds: elapsed,
    time: Number.isNaN(start) ? undefined : { startsAt: start, endsAt: start + c.session.duration_minutes * 60_000, closed: Boolean(c.session.ended_at) || c.session.status === 'completed' },
    studentsCount: here.length,
    coTeachersCount: 0,
    teacherVideo: null,
    nav: HOST_NAV,
    materials: c.materials.map((m) => ({ id: m.id, title: m.title, ...LOOK[m.kind], url: absolute(m.url, base) })),
    pdf: null,
    studentTiles: here.slice(0, TILES).map((l) => ({
      id: String(l.id),
      name: l.name,
      photo: l.avatar ? { uri: absolute(l.avatar, base) } : iconArt('person', 'blue'),
      videoOff: l.video_off,
      micKnown: false,
    })),
    othersCount: Math.max(0, here.length - TILES),
    pulseQuiz: null,
    comprehension: null,
    breakoutRooms: null,
    chat: null,
  };
}

/** The session the console opens without one named: the one running now, else the next, else the latest taught. */
export function pickHostSession(sessions: readonly Session[], now: Date): number | null {
  const t = now.getTime();
  const timed = sessions
    .filter((s) => s.status !== 'cancelled' && s.scheduled_start)
    .map((s) => ({ s, start: Date.parse(s.scheduled_start as string) }));
  const running = timed.find(({ s, start }) => s.status === 'scheduled' && !s.ended_at && start <= t && t < start + s.duration_minutes * 60_000);
  if (running) return running.s.id;
  const next = timed.filter(({ s, start }) => s.status === 'scheduled' && !s.ended_at && start > t).sort((a, b) => a.start - b.start)[0];
  if (next) return next.s.id;
  const latest = timed.filter(({ start }) => start <= t).sort((a, b) => b.start - a.start)[0];
  return latest ? latest.s.id : null;
}
