/**
 * The sign-in and sign-up panel's figures, counted by the API from the database
 * (GET /api/v1/site/reach/): learners, schools, and books and resources. Until they arrive, or when
 * they can't be read, the row shows its labels alone, never a made-up number.
 */
import { useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import type { IconName } from '@/lib/icons';
import { MOCK_DATA } from '@/lib/mock';

export type SiteReach = components['schemas']['SiteReach'];

export interface ReachStat {
  icon: IconName;
  label: string;
  /** The counted figure, or undefined while there is none to show. */
  value?: string;
}

const STALE_MS = 5 * 60_000;

const grouped = (n: number) => n.toLocaleString('en-US');

export function reachStats(reach: SiteReach | undefined): ReachStat[] {
  return [
    { icon: 'people', label: 'Learners', value: reach ? grouped(reach.learners) : undefined },
    { icon: 'school', label: 'Schools', value: reach ? grouped(reach.schools) : undefined },
    { icon: 'book', label: 'Books & Resources', value: reach ? grouped(reach.resources) : undefined },
    { icon: 'globe', label: 'Across\nUganda & Beyond' },
  ];
}

/** The counts, read once per visit; sample builds have no database, so they show the labels alone. */
export function useReachStats(): ReachStat[] {
  const query = useQuery({
    enabled: !MOCK_DATA,
    queryKey: ['site', 'reach'],
    queryFn: async (): Promise<SiteReach> => {
      const { data, error } = await api.GET('/api/v1/site/reach/');
      if (error || !data) throw new Error('Could not count Maple’s reach.');
      return data;
    },
    staleTime: STALE_MS,
    retry: 1,
  });
  return reachStats(query.data);
}
