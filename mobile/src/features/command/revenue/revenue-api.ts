/**
 * Maple's revenue page, for its admins: a month of it (GET /api/v1/command/revenue/?month=YYYY-MM), by default the
 * newest month with settlement batches.
 */
import { useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';

const LOAD_FAILED = 'Could not load the revenue ledger.';

export function useCommandRevenue(month: string | null) {
  return useQuery({
    queryKey: ['command', 'revenue', month ?? 'newest'],
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/command/revenue/', { params: { query: month ? { month } : {} } });
      if (error || !data) throw new Error(LOAD_FAILED);
      return data;
    },
  });
}
