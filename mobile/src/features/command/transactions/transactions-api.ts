/**
 * Maple's payments, for its admins: the page (GET /api/v1/command/transactions/), and what an admin does: record
 * money received outside the gateways, ask for a refund (a second admin approves it before the provider that
 * took the payment sends it back), ask a failed payment again,
 * and email a receipt. Each action answers with the API's refusal, if any, in its own words, and reloads the page
 * when it went through.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import type { TransactionsLive, TxnLine, TxnOutcome } from '@/features/command/finance/TransactionsViews';
import { api, API_URL } from '@/lib/api/client';

import { type ApiTransaction, transactionRow } from './transactions-data';

const KEY = ['command', 'transactions'] as const;
const LOAD_FAILED = 'Could not load Maple’s payments.';
const SEND_FAILED = 'That didn’t go through. Please try again.';

const problem = (error: unknown) => (error as { detail?: string } | undefined)?.detail ?? SEND_FAILED;

export function useCommandTransactions() {
  return useQuery({
    queryKey: KEY,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/command/transactions/');
      if (error || !data) throw new Error(LOAD_FAILED);
      return data;
    },
  });
}

export type TransactionActions = Omit<TransactionsLive, 'exportRows'>;

type Answer = Promise<{ data?: { transaction: ApiTransaction }; error?: unknown; response: Response }>;

export function useTransactionActions(): TransactionActions {
  const client = useQueryClient();
  return useMemo<TransactionActions>(() => {
    const one = async (answer: Answer): Promise<TxnOutcome> => {
      try {
        const { data, error, response } = await answer;
        if (error || !response.ok || !data) return { error: problem(error) };
        await client.invalidateQueries({ queryKey: KEY });
        return { txn: transactionRow(data.transaction, API_URL) };
      } catch {
        return { error: SEND_FAILED };
      }
    };
    const path = (t: TxnLine) => ({ params: { path: { id: t.apiId ?? 0 } } });
    return {
      record: (p) => one(api.POST('/api/v1/command/transactions/', { body: { reference: p.reference, customer: p.customer, amount_ugx: p.amount, provider: p.provider as 'Bank Transfer' } })),
      refund: (t, amount, reason) => one(api.POST('/api/v1/command/transactions/{id}/refund/', { ...path(t), body: { amount_ugx: amount, reason } })),
      decideRefund: (t, approve) => {
        const rid = { params: { path: { rid: t.awaiting?.id ?? 0 } } };
        return one(approve ? api.POST('/api/v1/command/transactions/refunds/{rid}/approve/', rid) : api.POST('/api/v1/command/transactions/refunds/{rid}/reject/', rid));
      },
      retry: (t) => one(api.POST('/api/v1/command/transactions/{id}/retry/', path(t))),
      receipt: (t) => one(api.POST('/api/v1/command/transactions/{id}/receipt/', path(t))),
    };
  }, [client]);
}
