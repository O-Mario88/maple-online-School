/**
 * Maple's payouts page, for its admins: the page (GET /api/v1/command/payouts/) and what an admin does on it: approve
 * a payout or several as themselves, hold or reject one, schedule the approved ones for the evening run, try a failed
 * transfer again and move a dispute on. Each answers with the API's refusal, if any, in its own words, and reloads
 * the page when it went through.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import type { PayoutOutcome, PayoutsLive } from '@/features/command/views/PayoutsViews';
import { api } from '@/lib/api/client';

const KEY = ['command', 'payouts'] as const;
const LOAD_FAILED = 'Could not load the payouts.';
const SEND_FAILED = 'That didn’t go through. Please try again.';

const problem = (error: unknown) => (error as { detail?: string } | undefined)?.detail ?? SEND_FAILED;

export function usePayoutsPage() {
  return useQuery({
    queryKey: KEY,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/command/payouts/');
      if (error || !data) throw new Error(LOAD_FAILED);
      return data;
    },
  });
}

export type PayoutActions = Omit<PayoutsLive, 'exportRows'>;

type Answer<T> = Promise<{ data?: T; error?: unknown; response: Response }>;

export function usePayoutActions(): PayoutActions {
  const client = useQueryClient();
  return useMemo<PayoutActions>(() => {
    /** Sends a request; on success reloads the page and answers what read(data) makes of it. */
    async function send<T, R>(answer: Answer<T>, read: (data: T) => R): Promise<R | { error: string }> {
      try {
        const { data, error, response } = await answer;
        if (error || !response.ok || !data) return { error: problem(error) };
        await client.invalidateQueries({ queryKey: KEY });
        return read(data);
      } catch {
        return { error: SEND_FAILED };
      }
    }
    const ref = (reference: string) => ({ params: { path: { ref: reference } } });
    return {
      approve: (p, as) => send(api.POST('/api/v1/command/payouts/{ref}/approve/', { ...ref(p.id), body: { as } }), (d) => ({ status: d.payout.status as PayoutOutcome['status'] })),
      decide: (p, status) =>
        send(status === 'Held' ? api.POST('/api/v1/command/payouts/{ref}/hold/', ref(p.id)) : api.POST('/api/v1/command/payouts/{ref}/reject/', ref(p.id)), () => ({ status })),
      approveMany: (references, as) => send(api.POST('/api/v1/command/payouts/approve/', { body: { references: [...references], as } }), (d) => d),
      disburse: () => send(api.POST('/api/v1/command/payouts/disburse/'), (d) => ({ scheduled: d.scheduled })),
      retry: (txn) =>
        send(api.POST('/api/v1/command/payouts/retries/{txn}/', { params: { path: { txn } } }), (d) => ({
          attempts: d.attempts,
          status: d.status === 'Manual Review' ? ('Manual Review' as const) : ('Scheduled' as const),
          waitMinutes: d.wait_minutes,
        })),
      advanceDispute: (reference) => send(api.POST('/api/v1/command/payouts/disputes/{ref}/advance/', ref(reference)), (d) => ({ status: d.status })),
    };
  }, [client]);
}
