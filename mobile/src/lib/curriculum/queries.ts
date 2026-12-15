import { useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { mockData } from '@/lib/mock';

import type { Programme } from './programme';
import ugandaProgramme from './uganda-programme.json';

const UGANDA_SNAPSHOT = ugandaProgramme as unknown as Programme;

/**
 * A country's national curriculum. It rarely changes, so it stays fresh for ten minutes.
 * On live builds it fetches from GET /api/v1/curriculum/programmes/{country}/; on design
 * builds (EXPO_PUBLIC_MOCK_DATA=true) it serves the verified Uganda NCDC P4–S6 snapshot so
 * every curriculum card renders real official NCDC data everywhere.
 */
export function useProgramme(country: string) {
  const code = country.toUpperCase();
  const isMock = mockData() != null;
  return useQuery({
    queryKey: ['curriculum', 'programme', code, isMock ? 'snapshot' : 'live'],
    staleTime: 10 * 60 * 1000,
    initialData: isMock && code === 'UG' ? UGANDA_SNAPSHOT : undefined,
    queryFn: async (): Promise<Programme> => {
      if (isMock && code === 'UG') return UGANDA_SNAPSHOT;
      const { data, error } = await api.GET('/api/v1/curriculum/programmes/{country}/', {
        params: { path: { country: code } },
      });
      if (error || !data) throw new Error('Could not load the curriculum.');
      return data;
    },
  });
}
