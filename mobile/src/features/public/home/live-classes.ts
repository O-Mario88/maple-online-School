/**
 * "Live Classes Happening Now" in real builds: the open classes under way or starting within a week,
 * from the public list (no sign-in), with the pictures Maple published and how many learners added each.
 */
import { useQuery } from '@tanstack/react-query';

import { api, API_URL } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';

import type { LiveClass } from './types';

type PublicOpenClass = components['schemas']['PublicOpenClass'];

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** "14 min", "2 h", "3 days": how long until a class starts. */
function startsIn(ms: number): string {
  if (ms < HOUR) return `${Math.max(1, Math.round(ms / MINUTE))} min`;
  // Whole hours and days, rounded down: a class 2 h 30 min away "starts in 2 h".
  if (ms < DAY) return `${Math.floor(ms / HOUR)} h`;
  const days = Math.floor(ms / DAY);
  return days === 1 ? '1 day' : `${days} days`;
}

/** An image the API serves, as an image source. */
const served = (url: string | null, base: string) => (url ? { uri: `${base}${url}` } : undefined);

/** The strip's cards for the classes that haven't ended, in the order given (soonest first). */
export function liveCards(rows: readonly PublicOpenClass[], now: Date, apiUrl: string = API_URL): LiveClass[] {
  const t = now.getTime();
  return rows
    .filter((r) => new Date(r.ends_at).getTime() > t)
    .map((r) => {
      const until = new Date(r.starts_at).getTime() - t;
      const card: LiveClass = {
        id: `open-${r.id}`,
        subject: r.title,
        board: r.board || r.subject,
        level: r.level || (r.kind === 'help' ? 'Help session' : 'Open class'),
        teacher: r.host_name,
        status: until <= 0 ? 'live' : 'soon',
        startsIn: until <= 0 ? '' : startsIn(until),
      };
      // Pictures and the learner count only when the class has them (no stand-ins, no zero).
      const photo = served(r.class_photo_url, apiUrl);
      const face = served(r.host_photo_url, apiUrl);
      return { ...card, ...(photo ? { photo } : {}), ...(face ? { face } : {}), ...(r.learners > 0 ? { learners: r.learners } : {}) };
    });
}

/** The homepage's live classes; empty while loading or if the list can't be read (the strip then hides). */
export function usePublicLiveClasses(enabled = true): readonly LiveClass[] {
  const query = useQuery({
    enabled,
    queryKey: ['open-classes', 'public'],
    queryFn: async (): Promise<readonly PublicOpenClass[]> => {
      const { data, error } = await api.GET('/api/v1/open-classes/public/');
      if (error || !data) throw new Error('Could not load live classes.');
      return data.results;
    },
    staleTime: MINUTE,
  });
  return query.data ? liveCards(query.data, new Date()) : [];
}
