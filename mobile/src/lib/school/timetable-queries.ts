import { useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { useSubmit } from '@/lib/api/use-submit';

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

export interface NewTerm {
  institution: number;
  name: string;
  start_date: string;
  end_date: string;
  is_active: boolean;
}

export function useAddTerm() {
  const client = useQueryClient();
  return useSubmit(
    async (body: NewTerm, key): Promise<Term> => {
      const { data, error } = await api.POST('/api/v1/scheduling/terms/', { params: { header: { 'Idempotency-Key': key } }, body });
      if (error || !data) fail(error as { detail?: string } | undefined, 'Could not add the term.');
      return data;
    },
    () => client.invalidateQueries({ queryKey: ['terms'] }),
  );
}
