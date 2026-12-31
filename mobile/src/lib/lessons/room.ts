/** When a teacher opens their own live lesson's room by its link, Maple records that they came. */
import { api } from '@/lib/api/client';

/** What a teacher is told when a class has no room to open or share. */
export const NO_ROOM_LINK = 'This class has no room link yet. Add one in the Teaching Calendar.';

const LIVE = /^live_session:(\d+)$/;

/** The live lesson a calendar event stands for, or null for any other event. */
export function liveSessionOf(event: string): number | null {
  const found = LIVE.exec(event);
  return found ? Number(found[1]) : null;
}

/**
 * Tells Maple the teacher is opening the room. It never waits and never stops the room opening: a browser blocks a
 * window opened after a wait. The API keeps the first arrival, and refuses one long before the lesson.
 */
export function recordRoomOpened(session: number | null): void {
  if (session === null) return;
  api
    .POST('/api/v1/live-sessions/live-session/{id}/join/', { params: { path: { id: session } } })
    .catch((e: unknown) => console.warn('The lesson’s start was not recorded.', e));
}
