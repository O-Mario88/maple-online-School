/**
 * React Query hooks for Maple Command › Finance › Settlement Reconciliation (`/api/v1/command/settlements/`).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { API_URL, session } from '@/lib/api/client';

import type { ApiSettlementsPage } from './settlements-data';

export const SETTLEMENTS_KEY = ['command', 'settlements'] as const;

async function parseJson<T>(res: Response, fallback: string): Promise<T> {
  const body = (await res.json().catch(() => null)) as (T & { detail?: string }) | null;
  if (!res.ok || !body) throw new Error(body?.detail ?? fallback);
  return body;
}

export function useMapleSettlements() {
  return useQuery({
    queryKey: SETTLEMENTS_KEY,
    queryFn: async (): Promise<ApiSettlementsPage> => {
      const res = await session.fetch(new Request(`${API_URL}/api/v1/command/settlements/`));
      return parseJson<ApiSettlementsPage>(res, 'Could not load settlement reconciliation.');
    },
    staleTime: 30_000,
  });
}

export function useSettlementActions() {
  const client = useQueryClient();

  const matchMut = useMutation({
    mutationFn: async (input: { batchId: string; deposit: number; bankAccount?: string }) => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/command/settlements/batches/${encodeURIComponent(input.batchId)}/match/`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ deposit: input.deposit, bank_account: input.bankAccount ?? '' }),
        }),
      );
      return parseJson<{ status: string; variance: number; page: ApiSettlementsPage }>(res, 'Could not match bank deposit.');
    },
    onSuccess: (out) => client.setQueryData(SETTLEMENTS_KEY, out.page),
  });

  const resolveMut = useMutation({
    mutationFn: async (input: { batchId: string; note: string }) => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/command/settlements/batches/${encodeURIComponent(input.batchId)}/resolve/`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ note: input.note }),
        }),
      );
      return parseJson<{ journal_note: string; page: ApiSettlementsPage }>(res, 'Could not resolve settlement difference.');
    },
    onSuccess: (out) => client.setQueryData(SETTLEMENTS_KEY, out.page),
  });

  const escalateMut = useMutation({
    mutationFn: async (batchId: string) => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/command/settlements/batches/${encodeURIComponent(batchId)}/escalate/`, {
          method: 'POST',
        }),
      );
      return parseJson<{ page: ApiSettlementsPage }>(res, 'Could not escalate settlement batch.');
    },
    onSuccess: (out) => client.setQueryData(SETTLEMENTS_KEY, out.page),
  });

  const syncMut = useMutation({
    mutationFn: async () => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/command/settlements/sync/`, {
          method: 'POST',
        }),
      );
      return parseJson<{ providers: number; batches: number; page: ApiSettlementsPage }>(res, 'Could not sync provider settlements.');
    },
    onSuccess: (out) => client.setQueryData(SETTLEMENTS_KEY, out.page),
  });

  return useMemo(
    () => ({
      matchDeposit: async (batchId: string, deposit: number, bankAccount?: string): Promise<{ status?: string; variance?: number; error?: string }> => {
        try {
          const out = await matchMut.mutateAsync({ batchId, deposit, bankAccount });
          return { status: out.status, variance: out.variance };
        } catch (err) {
          return { error: err instanceof Error ? err.message : 'Could not match bank deposit.' };
        }
      },
      resolveDifference: async (batchId: string, note: string): Promise<{ journalNote?: string; error?: string }> => {
        try {
          const out = await resolveMut.mutateAsync({ batchId, note });
          return { journalNote: out.journal_note };
        } catch (err) {
          return { error: err instanceof Error ? err.message : 'Could not resolve settlement difference.' };
        }
      },
      escalateBatch: async (batchId: string): Promise<{ error?: string }> => {
        try {
          await escalateMut.mutateAsync(batchId);
          return {};
        } catch (err) {
          return { error: err instanceof Error ? err.message : 'Could not escalate settlement batch.' };
        }
      },
      syncProviders: async (): Promise<{ providers?: number; batches?: number; error?: string }> => {
        try {
          const out = await syncMut.mutateAsync();
          return { providers: out.providers, batches: out.batches };
        } catch (err) {
          return { error: err instanceof Error ? err.message : 'Could not sync provider settlements.' };
        }
      },
    }),
    [matchMut, resolveMut, escalateMut, syncMut],
  );
}
