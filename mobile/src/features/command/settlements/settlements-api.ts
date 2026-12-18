/**
 * Maple's settlement batches, for its admins: a month of the page (GET /api/v1/command/settlements/?month=YYYY-MM)
 * and what an admin does on it: make batches for the days before today, match a bank deposit, resolve a difference
 * and escalate it to the provider. Each action answers with the API's refusal, if any, in its own words, and reloads
 * the page when it went through.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { api } from '@/lib/api/client';

import type { SettlementActions } from './SettlementDrawer';
import { checkedSettlements } from './settlements-model';

const KEY = ['command', 'settlements'] as const;
const LOAD_FAILED = 'Could not load the settlement batches.';
const SEND_FAILED = 'That didn’t go through. Please try again.';

const problem = (error: unknown) => (error as { detail?: string } | undefined)?.detail ?? SEND_FAILED;

/** "2026-12" for the month a date falls in. */
export function monthOf(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function useCommandSettlements(month: string) {
  return useQuery({
    queryKey: [...KEY, month],
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/command/settlements/', { params: { query: { month } } });
      if (error || !data) throw new Error(LOAD_FAILED);
      return checkedSettlements(data);
    },
  });
}

type Answer = Promise<{ error?: unknown; response: Response }>;

export function useSettlementActions(): SettlementActions {
  const client = useQueryClient();
  return useMemo<SettlementActions>(() => {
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
      match: (ref, deposit) => done(api.POST('/api/v1/command/settlements/{ref}/match/', { ...path(ref), body: { deposit_ugx: deposit } })),
      resolve: (ref, note) => done(api.POST('/api/v1/command/settlements/{ref}/resolve/', { ...path(ref), body: { note } })),
      escalate: (ref, note) => done(api.POST('/api/v1/command/settlements/{ref}/escalate/', { ...path(ref), body: { note } })),
    };
  }, [client]);
}
