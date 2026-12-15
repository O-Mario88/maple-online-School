/**
 * React Query hook for Maple Command › Executive Overview (`GET /api/v1/command/overview/`).
 */
import { useQuery } from '@tanstack/react-query';

import { API_URL, session } from '@/lib/api/client';

import type { ApiOverviewPage } from './overview-data';

export const OVERVIEW_KEY = ['command', 'overview'] as const;

export function useMapleOverview() {
  return useQuery({
    queryKey: OVERVIEW_KEY,
    queryFn: async (): Promise<ApiOverviewPage> => {
      const res = await session.fetch(new Request(`${API_URL}/api/v1/command/overview/`));
      const body = (await res.json().catch(() => null)) as (ApiOverviewPage & { detail?: string }) | null;
      if (!res.ok || !body) throw new Error(body?.detail ?? 'Could not load executive overview.');
      return body;
    },
    staleTime: 30_000,
  });
}
