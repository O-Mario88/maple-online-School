/**
 * React Query hooks for Maple Command › Platform Revenue, Escrow & Commission Ledger
 * (`/api/v1/command/revenue/`).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { API_URL, session } from '@/lib/api/client';

import type { ApiRevenueBatch, ApiRevenuePage } from './revenue-data';

export const REVENUE_KEY = ['command', 'revenue'] as const;

async function parseJson<T>(res: Response, fallback: string): Promise<T> {
  const body = (await res.json().catch(() => null)) as (T & { detail?: string }) | null;
  if (!res.ok || !body) throw new Error(body?.detail ?? fallback);
  return body;
}

export function useMapleRevenue() {
  return useQuery({
    queryKey: REVENUE_KEY,
    queryFn: async (): Promise<ApiRevenuePage> => {
      const res = await session.fetch(new Request(`${API_URL}/api/v1/command/revenue/`));
      return parseJson<ApiRevenuePage>(res, 'Could not load platform revenue ledger.');
    },
    staleTime: 30_000,
  });
}

export interface ReconcileResult {
  reconciled?: boolean;
  batch?: ApiRevenueBatch;
  balanced?: boolean;
  diff?: number;
  error?: string;
}

export function useRevenueActions() {
  const client = useQueryClient();

  const batchMut = useMutation({
    mutationFn: async (batchID: string) => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/command/revenue/batches/${encodeURIComponent(batchID)}/reconcile/`, {
          method: 'POST',
        }),
      );
      return parseJson<{ batch: ApiRevenueBatch; balanced: boolean; diff: number; page: ApiRevenuePage }>(
        res,
        'Could not reconcile settlement batch.',
      );
    },
    onSuccess: (out) => client.setQueryData(REVENUE_KEY, out.page),
  });

  const latestMut = useMutation({
    mutationFn: async () => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/command/revenue/reconcile-latest/`, {
          method: 'POST',
        }),
      );
      return parseJson<{ reconciled: boolean; batch?: ApiRevenueBatch; balanced?: boolean; diff?: number; page: ApiRevenuePage }>(
        res,
        'Could not reconcile latest batch.',
      );
    },
    onSuccess: (out) => client.setQueryData(REVENUE_KEY, out.page),
  });

  return useMemo(
    () => ({
      reconcileBatch: async (batchID: string): Promise<ReconcileResult> => {
        try {
          const out = await batchMut.mutateAsync(batchID);
          return { reconciled: true, batch: out.batch, balanced: out.balanced, diff: out.diff };
        } catch (err) {
          return { error: err instanceof Error ? err.message : 'Could not reconcile settlement batch.' };
        }
      },
      reconcileLatest: async (): Promise<ReconcileResult> => {
        try {
          const out = await latestMut.mutateAsync();
          return { reconciled: out.reconciled, batch: out.batch, balanced: out.balanced, diff: out.diff };
        } catch (err) {
          return { error: err instanceof Error ? err.message : 'Could not reconcile latest batch.' };
        }
      },
    }),
    [batchMut, latestMut],
  );
}
