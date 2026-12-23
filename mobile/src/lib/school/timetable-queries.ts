import { useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';

import type { Term } from './types';

function fail(error: { detail?: string } | undefined, fallback: string): never {
  throw new Error(error?.detail ?? fallback);
}

export function useTerms() {
  return useQuery({
    queryKey: ['terms'],
    queryFn: async (): Promise<Term[]> => {
      const { data, error } = await api.GET('/api/v1/scheduling/terms/');
      if (error || !data) fail(error, 'Could not load the terms.');
      return data.results;
    },
  });
}
