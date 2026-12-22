/**
 * The /event page's live event: the next one Maple has published (GET /api/v1/bootcamps/next/), read from its live
 * class page, in the shape the approved /event design draws.
 */
import { useLiveClass, useNextLiveEvent } from './live-api';
import type { LivePage } from './types';

export interface LiveEventFacts {
  title: string;
  teacher: string;
  /** "Saturday 7 Nov · 10:00–13:00 EAT". */
  when: string;
  seats: number;
  seatsLeft: number;
  priceUGX: number;
  syllabus: readonly string[];
}

const KAMPALA_MS = 3 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

const hhmm = (d: Date) => `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;

/** When an event runs, on Kampala's clock, as the design writes it. */
export function eventWhen(startUTC: number, minutes: number): string {
  const start = new Date(startUTC + KAMPALA_MS);
  const end = new Date(startUTC + KAMPALA_MS + minutes * MINUTE_MS);
  return `${DAYS[start.getUTCDay()]} ${start.getUTCDate()} ${MONTHS[start.getUTCMonth()]} · ${hhmm(start)}–${hhmm(end)} EAT`;
}

/** A live class page as the event design draws it. Without a seat limit, the seats are the ones booked. */
export function eventFromLive(page: LivePage): LiveEventFacts {
  const seats = page.capacity ?? page.booked;
  return {
    title: `${page.title.lead} ${page.title.accent}`.trim(),
    teacher: page.teacher.name,
    when: eventWhen(page.startUTC, page.minutes),
    seats,
    seatsLeft: Math.max(0, seats - page.booked),
    priceUGX: page.priceUGX,
    syllabus: page.syllabus.map((s) => s.title),
  };
}

export type NextEventPageState =
  | { status: 'loading' }
  | { status: 'none' }
  | { status: 'failed'; retry: () => void }
  | { status: 'ready'; event: LiveEventFacts; page: LivePage };

/** The next live event and its page: loading, none open, failed (with a retry), or ready. */
export function useNextEventPage(enabled = true): NextEventPageState {
  const next = useNextLiveEvent(enabled);
  const live = useLiveClass(next.status === 'ready' ? next.slug : undefined, enabled && next.status === 'ready');
  if (next.status !== 'ready') return next;
  if (live.status === 'missing') return { status: 'none' };
  if (live.status !== 'ready') return live;
  return { status: 'ready', event: eventFromLive(live.page), page: live.page };
}
