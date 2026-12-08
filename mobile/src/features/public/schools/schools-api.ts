/** The For Schools page and the schools' plans from the API, for real builds of /schools and /schools/pricing. */
import { useQuery } from '@tanstack/react-query';

import { api, API_URL } from '@/lib/api/client';

import type { PricingData } from './InstitutionPricing';
import { type SchoolsPage, schoolsFromApi } from './schools';
import { schoolsPricingFromApi } from './schools-pricing';

const STALE_MS = 5 * 60_000;
const NOT_FOUND = 404;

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

export type SchoolsPricingState =
  | { status: 'loading' }
  | { status: 'failed'; retry: () => void }
  | { status: 'unpublished' }
  | { status: 'ready'; page: PricingData };

/** The schools' plans and pricing (GET /api/v1/site/schools/pricing/); not found until Maple publishes them. */
export function useSchoolsPricing(): SchoolsPricingState {
  const query = useQuery({
    queryKey: ['site', 'schools', 'pricing'],
    queryFn: async (): Promise<PricingData | null> => {
      const { data, error, response } = await api.GET('/api/v1/site/schools/pricing/');
      if (response.status === NOT_FOUND) return null;
      if (error || !data) throw new Error('Could not load the school plans.');
      return schoolsPricingFromApi(data, API_URL);
    },
    staleTime: STALE_MS,
    retry: 1,
  });
  if (query.isError) return { status: 'failed', retry: () => void query.refetch() };
  if (query.data === undefined) return { status: 'loading' };
  if (query.data === null) return { status: 'unpublished' };
  return { status: 'ready', page: query.data };
}
