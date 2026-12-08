/**
 * Career counselling from the API (GET /api/v1/learner/counselling/ and …/sessions/{id}/), in the shape the design's
 * Counselor & Sessions tab and its call screen draw. Maple keeps no ratings, session counts or prices, so those are
 * zero and the real build doesn't show them; "credits" is how many more sessions the learner may book now.
 */
import type { components } from '@/lib/api/schema';

import type { CC } from './useCompass';

type Api = components['schemas']['Counselling'];
type ApiSession = components['schemas']['CounsellingSession'];
type Counseling = CC['counseling'];
type Photo = Counseling['counselors'][number]['photo'];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n: number) => String(n).padStart(2, '0');

/** An instant as the device's local "YYYY-MM-DDTHH:mm", the form the design's times use. */
export function localAt(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const photoOf = (base: string, path: string): Photo => (path ? ({ uri: `${base}${path}` } as unknown as Photo) : (undefined as unknown as Photo));

/** "Credentials verified by Maple · Sep 2026" from "2026-09"; a counsellor is only listed once Maple has checked them. */
function checkedLine(verified: string): string {
  const [year, month] = verified.split('-').map(Number);
  const name = MONTHS[(month ?? 0) - 1];
  return year && name ? `Credentials verified by Maple · ${name} ${year}` : 'Credentials checked by Maple';
}

/** The learner's counselling, with times in local time; `now` is local "YYYY-MM-DDTHH:mm". */
export function counsellingFromApi(api: Api, base: string, now: string): Counseling {
  const booked = api.sessions.map((b) => ({ id: String(b.id), slotId: `session-${b.id}`, counselorId: String(b.counsellor_id), at: localAt(b.starts_at), topic: b.topic }));
  const coming = api.sessions.filter((b) => localAt(new Date(Date.parse(b.starts_at) + b.minutes * 60_000).toISOString()) > now).length;
  return {
    included: api.upcoming_limit,
    credits: Math.max(0, api.upcoming_limit - coming),
    pricePerSessionUGX: 0,
    counselors: api.counsellors.map((p) => ({
      id: String(p.id),
      name: p.name,
      title: p.title,
      photo: photoOf(base, p.photo),
      areas: p.areas,
      languages: p.languages,
      location: p.location,
      about: p.about,
      focus: p.focus,
      checked: checkedLine(p.verified),
      rating: 0,
      sessions: 0,
    })),
    slots: api.slots.map((s) => ({ id: String(s.id), counselorId: String(s.counsellor_id), at: localAt(s.starts_at) })),
    booked,
    topics: api.topics,
  };
}

export interface LiveSession {
  id: string;
  topic: string;
  at: string;
  minutes: number;
  opensAt: string;
  state: ApiSession['state'];
  joinUrl: string | null;
  counselor: { name: string; title: string; photo: Photo };
}

/** One session for the call screen: its room's link is there only while the room is open. */
export function sessionFromApi(s: ApiSession, base: string): LiveSession {
  return {
    id: String(s.id),
    topic: s.topic,
    at: localAt(s.starts_at),
    minutes: s.minutes,
    opensAt: localAt(s.opens_at),
    state: s.state,
    joinUrl: s.join_url ?? null,
    counselor: { name: s.counsellor.name, title: s.counsellor.title, photo: photoOf(base, s.counsellor.photo) },
  };
}
