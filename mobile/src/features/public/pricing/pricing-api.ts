/** The pricing page from the API (GET /api/v1/site/pricing/), for real builds of /pricing. */
import { useQuery } from '@tanstack/react-query';

import { api, API_URL } from '@/lib/api/client';

import { pricingFromApi } from './pricing';

const STALE_MS = 5 * 60_000;

export function usePricing() {
  return useQuery({
    queryKey: ['site', 'pricing'],
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/site/pricing/');
      if (error || !data) throw new Error('Could not load pricing.');
      return pricingFromApi(data, API_URL);
    },
    staleTime: STALE_MS,
  });
}
