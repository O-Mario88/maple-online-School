/** Maple Shorts from the API (GET /api/v1/site/shorts/), for real builds of /shorts. */
import { useQuery } from '@tanstack/react-query';

import { api, API_URL } from '@/lib/api/client';

import { shortsFromApi } from './shorts-data';

const STALE_MS = 5 * 60_000;

export function useSiteShorts(enabled = true) {
  return useQuery({
    queryKey: ['site', 'shorts'],
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/site/shorts/');
      if (error || !data) throw new Error('Could not load Maple Shorts.');
      return shortsFromApi(data, API_URL);
    },
    staleTime: STALE_MS,
    enabled,
  });
}
