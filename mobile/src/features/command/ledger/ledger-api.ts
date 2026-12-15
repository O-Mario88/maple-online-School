/**
 * React Query hooks for Maple Command › Finance › Corporate General Ledger (/api/v1/command/accounting/).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { API_URL, session } from '@/lib/api/client';

import type { ApiLedgerPage } from './ledger-data';

export const COMMAND_ACCOUNTING_KEY = ['command', 'accounting'] as const;

async function parseJson<T>(res: Response, fallback: string): Promise<T> {
  const body = (await res.json().catch(() => null)) as (T & { detail?: string }) | null;
  if (!res.ok || !body) throw new Error(body?.detail ?? fallback);
  return body;
}

export function useMapleLedger() {
  return useQuery({
    queryKey: COMMAND_ACCOUNTING_KEY,
    queryFn: async (): Promise<ApiLedgerPage> => {
      const res = await session.fetch(new Request(`${API_URL}/api/v1/command/accounting/`));
      return parseJson<ApiLedgerPage>(res, 'Could not load general ledger.');
    },
    staleTime: 30_000,
  });
}

export function useLedgerActions() {
  const client = useQueryClient();

  const createMut = useMutation({
    mutationFn: async (v: {
      date: string;
      narration: string;
      debitAccount: string;
      creditAccount: string;
      amountUGX: number;
      post: boolean;
    }) => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/command/accounting/journals/`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            date: v.date,
            narration: v.narration,
            debit_account: v.debitAccount,
            credit_account: v.creditAccount,
            amount_ugx: v.amountUGX,
            post: v.post,
          }),
        }),
      );
      return parseJson<{ entry: { id: string }; page: ApiLedgerPage }>(res, 'Could not save journal.');
    },
    onSuccess: (data) => client.setQueryData(COMMAND_ACCOUNTING_KEY, data.page),
  });

  const postMut = useMutation({
    mutationFn: async (no: string) => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/command/accounting/journals/${encodeURIComponent(no)}/post/`, {
          method: 'POST',
        }),
      );
      return parseJson<{ page: ApiLedgerPage }>(res, 'Could not post journal.');
    },
    onSuccess: (data) => client.setQueryData(COMMAND_ACCOUNTING_KEY, data.page),
  });

  const reverseMut = useMutation({
    mutationFn: async (v: { no: string; reason: string; date: string }) => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/command/accounting/journals/${encodeURIComponent(v.no)}/reverse/`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ reason: v.reason, date: v.date }),
        }),
      );
      return parseJson<{ reversal: { id: string }; page: ApiLedgerPage }>(res, 'Could not reverse journal.');
    },
    onSuccess: (data) => client.setQueryData(COMMAND_ACCOUNTING_KEY, data.page),
  });

  const bankBookMut = useMutation({
    mutationFn: async () => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/command/accounting/bank-reconciliation/book/`, {
          method: 'POST',
        }),
      );
      return parseJson<{ booked_count: number; page: ApiLedgerPage }>(res, 'Could not reconcile bank items.');
    },
    onSuccess: (data) => client.setQueryData(COMMAND_ACCOUNTING_KEY, data.page),
  });

  const reqCloseMut = useMutation({
    mutationFn: async (v: { name: string; actingAs: string }) => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/command/accounting/periods/${encodeURIComponent(v.name)}/request-close/`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ acting_as: v.actingAs }),
        }),
      );
      return parseJson<{ page: ApiLedgerPage }>(res, 'Could not request period close.');
    },
    onSuccess: (data) => client.setQueryData(COMMAND_ACCOUNTING_KEY, data.page),
  });

  const approveCloseMut = useMutation({
    mutationFn: async (v: { name: string; actingAs: string }) => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/command/accounting/periods/${encodeURIComponent(v.name)}/approve-close/`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ acting_as: v.actingAs }),
        }),
      );
      return parseJson<{ page: ApiLedgerPage }>(res, 'Could not approve period close.');
    },
    onSuccess: (data) => client.setQueryData(COMMAND_ACCOUNTING_KEY, data.page),
  });

  return useMemo(
    () => ({
      createJournal: async (v: {
        date: string;
        narration: string;
        debitAccount: string;
        creditAccount: string;
        amountUGX: number;
        post: boolean;
      }): Promise<{ error?: string; id?: string }> => {
        try {
          const out = await createMut.mutateAsync(v);
          return { id: out.entry.id };
        } catch (e) {
          return { error: e instanceof Error ? e.message : 'Could not save journal.' };
        }
      },
      postJournal: async (no: string): Promise<{ error?: string }> => {
        try {
          await postMut.mutateAsync(no);
          return {};
        } catch (e) {
          return { error: e instanceof Error ? e.message : 'Could not post journal.' };
        }
      },
      reverseJournal: async (no: string, reason: string, date: string): Promise<{ error?: string; id?: string }> => {
        try {
          const out = await reverseMut.mutateAsync({ no, reason, date });
          return { id: out.reversal.id };
        } catch (e) {
          return { error: e instanceof Error ? e.message : 'Could not reverse journal.' };
        }
      },
      bookBankItems: async (): Promise<{ error?: string; count?: number }> => {
        try {
          const out = await bankBookMut.mutateAsync();
          return { count: out.booked_count };
        } catch (e) {
          return { error: e instanceof Error ? e.message : 'Could not book bank items.' };
        }
      },
      requestClose: async (name: string, actingAs: string): Promise<{ error?: string }> => {
        try {
          await reqCloseMut.mutateAsync({ name, actingAs });
          return {};
        } catch (e) {
          return { error: e instanceof Error ? e.message : 'Could not request period close.' };
        }
      },
      approveClose: async (name: string, actingAs: string): Promise<{ error?: string }> => {
        try {
          await approveCloseMut.mutateAsync({ name, actingAs });
          return {};
        } catch (e) {
          return { error: e instanceof Error ? e.message : 'Could not approve period close.' };
        }
      },
    }),
    [createMut, postMut, reverseMut, bankBookMut, reqCloseMut, approveCloseMut],
  );
}
