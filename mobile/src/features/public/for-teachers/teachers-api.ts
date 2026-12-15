/** The For Teachers page from the API (GET /api/v1/site/teachers/), for real builds of /teachers. */
import { useQuery } from '@tanstack/react-query';

import { api, API_URL } from '@/lib/api/client';
import { isServed } from '@/lib/served';

import { type TeachersPage, teachersFromApi } from './teachers';

const STALE_MS = 5 * 60_000;

/**
 * The For Teachers page Maple stored: undefined while it loads, the API's when it has one, or null when
 * it has none yet (404) or can't be read, so the page draws its built-in one.
 */
export function useSiteTeachers(): TeachersPage | null | undefined {
  const query = useQuery({
    queryKey: ['site', 'teachers'],
    queryFn: async (): Promise<TeachersPage | null> => {
      const { data, error, response } = await api.GET('/api/v1/site/teachers/');
      if (response.status === 404) return null;
      if (error || !data) throw new Error('Could not load the For Teachers page.');
      return teachersFromApi(data, API_URL, (href) => isServed(href as Parameters<typeof isServed>[0]));
    },
    staleTime: STALE_MS,
    retry: 1,
  });
  if (query.isError) return null;
  return query.data;
}
