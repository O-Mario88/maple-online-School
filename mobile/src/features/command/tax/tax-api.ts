/**
 * React Query hooks for Maple Command › Finance › Tax & Compliance (`/api/v1/command/tax/`).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { API_URL, session } from '@/lib/api/client';

import type { ApiTaxFiling, ApiTaxPage, ApiTaxTxn } from './tax-data';

export const TAX_KEY = ['command', 'tax'] as const;

async function parseJson<T>(res: Response, fallback: string): Promise<T> {
  const body = (await res.json().catch(() => null)) as (T & { detail?: string }) | null;
  if (!res.ok || !body) throw new Error(body?.detail ?? fallback);
  return body;
}

export function useMapleTax() {
  return useQuery({
    queryKey: TAX_KEY,
    queryFn: async (): Promise<ApiTaxPage> => {
      const res = await session.fetch(new Request(`${API_URL}/api/v1/command/tax/`));
      return parseJson<ApiTaxPage>(res, 'Could not load tax & compliance ledger.');
    },
    staleTime: 30_000,
  });
}

export function useTaxActions() {
  const client = useQueryClient();

  const resendMut = useMutation({
    mutationFn: async (refID: string) => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/command/tax/transactions/${encodeURIComponent(refID)}/efris/`, {
          method: 'POST',
        }),
      );
      return parseJson<{ txn: ApiTaxTxn; page: ApiTaxPage }>(res, 'Could not resend transaction to eFRIS.');
    },
    onSuccess: (out) => client.setQueryData(TAX_KEY, out.page),
  });

  const fileMut = useMutation({
    mutationFn: async (filingID: string) => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/command/tax/filings/${encodeURIComponent(filingID)}/file/`, {
          method: 'POST',
        }),
      );
      return parseJson<{ filing: ApiTaxFiling; page: ApiTaxPage }>(res, 'Could not file tax return.');
    },
    onSuccess: (out) => client.setQueryData(TAX_KEY, out.page),
  });

  const syncMut = useMutation({
    mutationFn: async () => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/command/tax/efris/sync/`, {
          method: 'POST',
        }),
      );
      return parseJson<{ synced_count: number; page: ApiTaxPage }>(res, 'Could not sync with URA eFRIS.');
    },
    onSuccess: (out) => client.setQueryData(TAX_KEY, out.page),
  });

  return useMemo(
    () => ({
      resendEfris: async (refID: string): Promise<{ receipt?: string; error?: string }> => {
        try {
          const out = await resendMut.mutateAsync(refID);
          return { receipt: out.txn.efris_receipt ?? undefined };
        } catch (err) {
          return { error: err instanceof Error ? err.message : 'Could not resend transaction to eFRIS.' };
        }
      },
      fileReturn: async (filingID: string): Promise<{ title?: string; error?: string }> => {
        try {
          const out = await fileMut.mutateAsync(filingID);
          return { title: out.filing.title };
        } catch (err) {
          return { error: err instanceof Error ? err.message : 'Could not file tax return.' };
        }
      },
      syncEfris: async (): Promise<{ syncedCount?: number; error?: string }> => {
        try {
          const out = await syncMut.mutateAsync();
          return { syncedCount: out.synced_count };
        } catch (err) {
          return { error: err instanceof Error ? err.message : 'Could not sync with URA eFRIS.' };
        }
      },
    }),
    [resendMut, fileMut, syncMut],
  );
}
