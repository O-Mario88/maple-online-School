/** A tutor's side of the bookings: requests waiting for a time, and the sessions they will teach. */
import type { ApiBooking, TimedBooking } from './from-api';

/** The room opens this long before a session starts, as it does for live classes. */
const OPENS_BEFORE_MS = 15 * 60_000;

export interface TeachingSession {
  id: string;
  subject: string;
  startsAt: string;
  minutes: number;
  group: boolean;
  learners: string[];
  link: string;
  /** The room can be opened now. */
  open: boolean;
}

export interface Teaching {
  requests: ApiBooking[];
  sessions: TeachingSession[];
}

const isBooked = (b: ApiBooking): b is TimedBooking => b.status === 'booked' && b.starts_at != null && b.ends_at != null;

/** The tutor's bookings as they teach them: one entry for a group's learners, soonest first, without what is over. */
export function teachingFrom(bookings: readonly ApiBooking[], tutor: number, now: Date): Teaching {
  const mine = bookings.filter((b) => b.tutor === tutor);
  const groups = new Map<string, TimedBooking[]>();
  for (const b of mine.filter(isBooked)) {
    if (new Date(b.ends_at) <= now) continue;
    const key = b.kind === 'group' ? `group ${b.starts_at}` : String(b.id);
    groups.set(key, [...(groups.get(key) ?? []), b]);
  }
  const sessions = [...groups.values()].map((places): TeachingSession => {
    const first = places[0];
    return {
      id: String(first.id),
      subject: first.subject,
      startsAt: first.starts_at,
      minutes: first.minutes,
      group: first.kind === 'group',
      learners: places.map((p) => p.learner_name),
      link: first.meeting_link,
      open: new Date(first.starts_at).getTime() - OPENS_BEFORE_MS <= now.getTime(),
    };
  });
  return { requests: mine.filter((b) => b.status === 'requested'), sessions: sessions.sort((a, b) => a.startsAt.localeCompare(b.startsAt)) };
}
