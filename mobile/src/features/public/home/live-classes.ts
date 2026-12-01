/**
 * "Live Classes Happening Now" in real builds: the open classes under way or starting within a week,
 * from the public list (no sign-in). Real classes carry no photo, host photo or head count, so the
 * cards show none (the strip draws tiles instead).
 */
import { useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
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

/** The strip's cards for the classes that haven't ended, in the order given (soonest first). */
export function liveCards(rows: readonly PublicOpenClass[], now: Date): LiveClass[] {
  const t = now.getTime();
  return rows
    .filter((r) => new Date(r.ends_at).getTime() > t)
    .map((r) => {
      const until = new Date(r.starts_at).getTime() - t;
      return {
        id: `open-${r.id}`,
        subject: r.title,
        board: r.subject,
        level: r.kind === 'help' ? 'Help session' : 'Open class',
        teacher: r.host_name,
        status: until <= 0 ? 'live' : 'soon',
        startsIn: until <= 0 ? '' : startsIn(until),
      };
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
