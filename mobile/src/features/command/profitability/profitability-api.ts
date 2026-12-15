/**
 * React Query hook for Maple Command › Finance › Unit Economics & Profitability
 * (`GET /api/v1/command/profitability/`).
 */
import { useQuery } from '@tanstack/react-query';

import { API_URL, session } from '@/lib/api/client';

import type { ApiProfitabilityPage } from './profitability-data';

export const PROFITABILITY_KEY = ['command', 'profitability'] as const;

async function parseJson<T>(res: Response, fallback: string): Promise<T> {
  const body = (await res.json().catch(() => null)) as (T & { detail?: string }) | null;
  if (!res.ok || !body) throw new Error(body?.detail ?? fallback);
  return body;
}

export function useMapleProfitability() {
  return useQuery({
    queryKey: PROFITABILITY_KEY,
    queryFn: async (): Promise<ApiProfitabilityPage> => {
      const res = await session.fetch(new Request(`${API_URL}/api/v1/command/profitability/`));
      return parseJson<ApiProfitabilityPage>(res, 'Could not load unit economics & profitability.');
    },
    staleTime: 30_000,
  });
}
