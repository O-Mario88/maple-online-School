/** The For Schools page from the API (GET /api/v1/site/schools/), for real builds of /schools. */
import { useQuery } from '@tanstack/react-query';

import { api, API_URL } from '@/lib/api/client';

import { type SchoolsPage, schoolsFromApi } from './schools';

const STALE_MS = 5 * 60_000;

export type SchoolsState = { status: 'loading' } | { status: 'failed'; retry: () => void } | { status: 'ready'; page: SchoolsPage };

export function useSchools(): SchoolsState {
  const query = useQuery({
    queryKey: ['site', 'schools'],
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/site/schools/');
      if (error || !data) throw new Error('Could not load the schools page.');
      return schoolsFromApi(data, API_URL);
    },
    staleTime: STALE_MS,
    retry: 1,
  });
  if (query.isError) return { status: 'failed', retry: () => void query.refetch() };
  if (query.data === undefined) return { status: 'loading' };
  return { status: 'ready', page: query.data };
}
