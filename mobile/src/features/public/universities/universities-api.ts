/** The University & Programs Directory from the API, for real builds of /universities and /universities/:slug. */
import { useQuery } from '@tanstack/react-query';

import { directoryFromApi } from '@/features/learner/careers/compass-data';
import type { CC } from '@/features/learner/careers/useCompass';
import { api, API_URL } from '@/lib/api/client';

const STALE_MS = 5 * 60_000;
const NOT_FOUND = 404;

export type UniversitiesState = { status: 'loading' } | { status: 'failed'; retry: () => void } | { status: 'unpublished' } | { status: 'ready'; cc: CC };

/** The institutions and programs Maple published (GET /api/v1/universities/); not found until it publishes them. */
export function useUniversities(): UniversitiesState {
  const query = useQuery({
    queryKey: ['universities'],
    queryFn: async (): Promise<CC | null> => {
      const { data, error, response } = await api.GET('/api/v1/universities/');
      if (response.status === NOT_FOUND) return null;
      if (error || !data) throw new Error('Could not load the directory.');
      return directoryFromApi(data, API_URL);
    },
    staleTime: STALE_MS,
    retry: 1,
  });
  if (query.isError) return { status: 'failed', retry: () => void query.refetch() };
  if (query.data === undefined) return { status: 'loading' };
  if (query.data === null) return { status: 'unpublished' };
  return { status: 'ready', cc: query.data };
}
