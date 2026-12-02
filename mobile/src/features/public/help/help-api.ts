/** The help centre from the API (GET /api/v1/site/help/), for real builds of /help. */
import { useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { isServed } from '@/lib/served';

import { helpFromApi } from './help';

const STALE_MS = 5 * 60_000;

export function useHelp() {
  return useQuery({
    queryKey: ['site', 'help'],
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/site/help/');
      if (error || !data) throw new Error('Could not load help.');
      return helpFromApi(data, (href) => isServed(href as Parameters<typeof isServed>[0]));
    },
    staleTime: STALE_MS,
  });
}
