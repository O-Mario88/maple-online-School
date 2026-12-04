/** The About page from the API (GET /api/v1/site/about/), for real builds of /about. */
import { useQuery } from '@tanstack/react-query';

import { api, API_URL } from '@/lib/api/client';
import { isServed } from '@/lib/served';

import { type AboutPage, aboutFromApi } from './about';

const STALE_MS = 5 * 60_000;

/**
 * The About page Maple stored: undefined while it loads, the API's when it has one, or null when it has
 * none yet (404) or can't be read, so the page draws its built-in About.
 */
export function useSiteAbout(): AboutPage | null | undefined {
  const query = useQuery({
    queryKey: ['site', 'about'],
    queryFn: async (): Promise<AboutPage | null> => {
      const { data, error, response } = await api.GET('/api/v1/site/about/');
      if (response.status === 404) return null;
      if (error || !data) throw new Error('Could not load the About page.');
      return aboutFromApi(data, API_URL, (href) => isServed(href as Parameters<typeof isServed>[0]));
    },
    staleTime: STALE_MS,
    retry: 1,
  });
  if (query.isError) return null;
  return query.data;
}
