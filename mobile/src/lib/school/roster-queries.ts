import { useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';

import type { SchoolMember } from './types';

function fail(error: { detail?: string } | undefined, fallback: string): never {
  throw new Error(error?.detail ?? fallback);
}

/** Everyone in the schools the person leads (and their own memberships elsewhere). */
export function useMembers() {
  return useQuery({
    queryKey: ['members'],
    queryFn: async (): Promise<SchoolMember[]> => {
      const { data, error } = await api.GET('/api/v1/institution-memberships/');
      if (error || !data) fail(error as { detail?: string } | undefined, 'Could not load the school’s people.');
      return data.results;
    },
  });
}
