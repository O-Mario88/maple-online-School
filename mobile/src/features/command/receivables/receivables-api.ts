/**
 * React Query hooks for Maple Command › Finance › Enterprise Accounts Receivable (/api/v1/command/receivables/).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { API_URL, session } from '@/lib/api/client';

import type { ApiReceivablesPage } from './receivables-data';

export const COMMAND_RECEIVABLES_KEY = ['command', 'receivables'] as const;

async function parseJson<T>(res: Response, fallback: string): Promise<T> {
  const body = (await res.json().catch(() => null)) as (T & { detail?: string }) | null;
  if (!res.ok || !body) throw new Error(body?.detail ?? fallback);
  return body;
}

export function useMapleReceivables() {
  return useQuery({
    queryKey: COMMAND_RECEIVABLES_KEY,
    queryFn: async (): Promise<ApiReceivablesPage> => {
      const res = await session.fetch(new Request(`${API_URL}/api/v1/command/receivables/`));
      return parseJson<ApiReceivablesPage>(res, 'Could not load enterprise receivables.');
    },
    staleTime: 30_000,
  });
}

export function useReceivableActions() {
  const client = useQueryClient();

  const payMut = useMutation({
    mutationFn: async (v: { id: string; amount: number; method: string }) => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/command/receivables/${encodeURIComponent(v.id)}/payments/`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ amount_ugx: v.amount, method: v.method }),
        }),
      );
      return parseJson<{ page: ApiReceivablesPage }>(res, 'Could not record payment.');
    },
    onSuccess: (data) => client.setQueryData(COMMAND_RECEIVABLES_KEY, data.page),
  });

  const pledgeMut = useMutation({
    mutationFn: async (v: { id: string; amount: number; due: string }) => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/command/receivables/${encodeURIComponent(v.id)}/commitments/`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ amount_ugx: v.amount, due: v.due }),
        }),
      );
      return parseJson<{ page: ApiReceivablesPage }>(res, 'Could not save promise to pay.');
    },
    onSuccess: (data) => client.setQueryData(COMMAND_RECEIVABLES_KEY, data.page),
  });

  const remindMut = useMutation({
    mutationFn: async (v: { id: string; channel: string }) => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/command/receivables/${encodeURIComponent(v.id)}/reminders/`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ channel: v.channel }),
        }),
      );
      return parseJson<{ page: ApiReceivablesPage }>(res, 'Could not send reminder.');
    },
    onSuccess: (data) => client.setQueryData(COMMAND_RECEIVABLES_KEY, data.page),
  });

  const followupMut = useMutation({
    mutationFn: async (id: string) => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/command/receivables/${encodeURIComponent(id)}/followups/`, {
          method: 'POST',
        }),
      );
      return parseJson<{ page: ApiReceivablesPage }>(res, 'Could not log follow-up.');
    },
    onSuccess: (data) => client.setQueryData(COMMAND_RECEIVABLES_KEY, data.page),
  });

  return useMemo(
    () => ({
      recordPayment: async (id: string, amount: number, method: string): Promise<{ error?: string }> => {
        try {
          await payMut.mutateAsync({ id, amount, method });
          return {};
        } catch (e) {
          return { error: e instanceof Error ? e.message : 'Could not record payment.' };
        }
      },
      pledge: async (id: string, amount: number, due: string): Promise<{ error?: string }> => {
        try {
          await pledgeMut.mutateAsync({ id, amount, due });
          return {};
        } catch (e) {
          return { error: e instanceof Error ? e.message : 'Could not save promise.' };
        }
      },
      remind: async (id: string, channel: string): Promise<{ error?: string }> => {
        try {
          await remindMut.mutateAsync({ id, channel });
          return {};
        } catch (e) {
          return { error: e instanceof Error ? e.message : 'Could not send reminder.' };
        }
      },
      followup: async (id: string): Promise<{ error?: string }> => {
        try {
          await followupMut.mutateAsync(id);
          return {};
        } catch (e) {
          return { error: e instanceof Error ? e.message : 'Could not log follow-up.' };
        }
      },
    }),
    [payMut, pledgeMut, remindMut, followupMut],
  );
}
