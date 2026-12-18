/**
 * The live classroom on a real build, from the live session (GET /api/v1/live-sessions/live-session/{id}/).
 * The class itself runs in its video room (Jitsi or BigBlueButton, through the join link), so the room's
 * facts come from the session and the stage offers the way in. Chat, the transcript, the video tiles and
 * the rest have no source yet and stay out (D17).
 */
import { type LiveSession, liveAction } from '@/lib/lessons/live';

export type ClassroomState = 'join' | 'wait' | 'ended' | 'replay' | 'cancelled';

export interface ClassroomFacts {
  id: number;
  title: string;
  /** The subject, where the sample shows the exam board and class. */
  board: string;
  students: number;
  teacher: string;
  /** Seconds since the start, for the running clock; 0 before it starts. */
  startSeconds: number;
  lengthSeconds: number;
  /** True only between the start and the end: the LIVE badge and the clock show then. */
  live: boolean;
  state: ClassroomState;
  startsAt: string | null;
  replay: string | null;
  notes: string | null;
}

const MS = 1000;
const MINUTE = 60;

export function classroomFromSession(s: LiveSession, now: Date): ClassroomFacts {
  const action = liveAction(s, now);
  const lengthSeconds = s.duration_minutes * MINUTE;
  const started = s.scheduled_start ? Math.floor((now.getTime() - new Date(s.scheduled_start).getTime()) / MS) : -1;
  const live = action.kind === 'join' && started >= 0 && started <= lengthSeconds;
  const notes = s.description?.trim() ? s.description.trim() : null;
  return {
    id: s.id,
    title: s.title,
    board: s.subject,
    students: s.enrolled_count,
    teacher: s.hostName,
    startSeconds: live ? started : 0,
    lengthSeconds,
    live,
    state: action.kind,
    startsAt: s.scheduled_start,
    replay: action.kind === 'replay' ? action.href : null,
    notes,
  };
}

/** The live session a classroom address names: a whole number above 0, or null. */
export function sessionIdOf(param: string | undefined): number | null {
  if (!param || !/^\d+$/.test(param)) return null;
  const id = Number(param);
  return id > 0 ? id : null;
}

/**
 * How Maple's own live room opens. In the learner's low-data mode it opens on the whiteboard, with the data
 * saver on, so the class is the teacher's voice and the board; Teams classes keep Teams' own settings.
 */
export function roomOpening(lowData: boolean): { whiteboard: boolean; saver: boolean } {
  return { whiteboard: lowData, saver: lowData };
}
