/**
 * Maple's settlement batches, for its admins: the page (GET /api/v1/command/settlements/) and what an admin does on
 * it: make batches for the days before today, match a bank deposit, explain a difference and escalate to the
 * provider. Each action answers with the API's refusal, if any, in its own words, and reloads the page when it went
 * through.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import type { SettlementsLive } from '@/features/command/finance/SettlementsViews';
import { api } from '@/lib/api/client';

const KEY = ['command', 'settlements'] as const;
const LOAD_FAILED = 'Could not load the settlement batches.';
const SEND_FAILED = 'That didn’t go through. Please try again.';

const problem = (error: unknown) => (error as { detail?: string } | undefined)?.detail ?? SEND_FAILED;

export function useCommandSettlements() {
  return useQuery({
    queryKey: KEY,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/command/settlements/');
      if (error || !data) throw new Error(LOAD_FAILED);
      return data;
    },
  });
}

type Answer = Promise<{ error?: unknown; response: Response }>;

export function useSettlementActions(): SettlementsLive {
  const client = useQueryClient();
  return useMemo<SettlementsLive>(() => {
    const done = async (answer: Answer): Promise<string | undefined> => {
      try {
        const { error, response } = await answer;
        if (error || !response.ok) return problem(error);
        await client.invalidateQueries({ queryKey: KEY });
        return undefined;
      } catch {
        return SEND_FAILED;
      }
    };
    const path = (ref: string) => ({ params: { path: { ref } } });
    return {
      sync: async () => {
        try {
          const { data, error } = await api.POST('/api/v1/command/settlements/sync/');
          if (error || !data) return { error: problem(error) };
          await client.invalidateQueries({ queryKey: KEY });
          return { created: data.created };
        } catch {
          return { error: SEND_FAILED };
        }
      },
      match: (b, deposit) => done(api.POST('/api/v1/command/settlements/{ref}/match/', { ...path(b.id), body: { deposit_ugx: deposit } })),
      resolve: (b, note) => done(api.POST('/api/v1/command/settlements/{ref}/resolve/', { ...path(b.id), body: { note } })),
      escalate: (b) => done(api.POST('/api/v1/command/settlements/{ref}/escalate/', path(b.id))),
    };
  }, [client]);
}
