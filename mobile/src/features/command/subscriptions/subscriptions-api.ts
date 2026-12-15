/**
 * Maple's subscriptions, for its admins: the page (GET /api/v1/command/subscriptions/), and what an admin does:
 * subscribing a school or learner, putting a plan on sale, changing a plan, cancelling, renewing, collecting a failed
 * payment again through the payer's provider, emailing renewal reminders and retrying failed payments in bulk. Each
 * action answers with the API's refusal, if any, in its own words, and reloads the page when it went through.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import type { SubOutcome, SubscriptionsLive } from '@/features/command/finance/SubscriptionsViews';
import { api, API_URL } from '@/lib/api/client';

import { type ApiSubscription, subscriptionRow } from './subscriptions-data';

const KEY = ['command', 'subscriptions'] as const;
const LOAD_FAILED = 'Could not load Maple’s subscriptions.';
const SEND_FAILED = 'That didn’t go through. Please try again.';

const problem = (error: unknown) => (error as { detail?: string } | undefined)?.detail ?? SEND_FAILED;

export function useCommandSubscriptions() {
  return useQuery({
    queryKey: KEY,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/command/subscriptions/');
      if (error || !data) throw new Error(LOAD_FAILED);
      return data;
    },
  });
}

export type SubscriptionActions = Omit<SubscriptionsLive, 'exportRows'>;

type Answer<T> = Promise<{ data?: T; error?: unknown; response: Response }>;

async function answered<T>(answer: Answer<T>): Promise<{ data?: T; error?: string }> {
  try {
    const { data, error, response } = await answer;
    return error || !response.ok ? { error: problem(error) } : { data };
  } catch {
    return { error: SEND_FAILED };
  }
}

export function useSubscriptionActions(): SubscriptionActions {
  const client = useQueryClient();
  return useMemo<SubscriptionActions>(() => {
    const reload = () => client.invalidateQueries({ queryKey: KEY });
    const done = async <T,>(answer: Answer<T>): Promise<{ data?: T; error?: string }> => {
      const out = await answered(answer);
      if (!out.error) await reload();
      return out;
    };
    const one = async (answer: Answer<{ subscription: ApiSubscription }>): Promise<SubOutcome> => {
      const out = await done(answer);
      return out.error || !out.data ? { error: out.error ?? SEND_FAILED } : { sub: subscriptionRow(out.data.subscription, API_URL) };
    };
    const path = (id: string) => ({ params: { path: { id: Number(id) } } });
    const ids = (list: readonly string[]) => ({ body: { ids: list.map(Number) } });
    return {
      create: (n) => one(api.POST('/api/v1/command/subscriptions/', { body: n })),
      createPlan: async (p) => ({
        error: (await done(api.POST('/api/v1/command/subscriptions/plans/', { body: { name: p.name, payer: p.payer, monthly_ugx: p.monthly, summary: p.summary } }))).error,
      }),
      changePlan: async (id, plan) => {
        const out = await done(api.POST('/api/v1/command/subscriptions/{id}/plan/', { ...path(id), body: { plan } }));
        return out.error || !out.data ? { error: out.error ?? SEND_FAILED } : { kind: out.data.kind, proration: out.data.proration_ugx };
      },
      cancel: (id, reason) => one(api.POST('/api/v1/command/subscriptions/{id}/cancel/', { ...path(id), body: { reason } })),
      renew: (id) => one(api.POST('/api/v1/command/subscriptions/{id}/renew/', path(id))),
      retry: async (id) => {
        const out = await done(api.POST('/api/v1/command/subscriptions/{id}/retry/', path(id)));
        return out.error || !out.data ? { error: out.error ?? SEND_FAILED } : { outcome: out.data.outcome, amount: out.data.amount_ugx };
      },
      reminders: async (list) => {
        const out = await done(api.POST('/api/v1/command/subscriptions/reminders/', ids(list)));
        return out.error ? { error: out.error } : { sent: out.data?.sent ?? [], noEmail: out.data?.no_email ?? [] };
      },
      retries: async (list) => {
        const out = await done(api.POST('/api/v1/command/subscriptions/retries/', ids(list)));
        if (out.error) return { error: out.error };
        return { pending: out.data?.pending ?? [], suspended: out.data?.suspended ?? [], paidWithCredits: out.data?.paid_with_credits ?? [] };
      },
    };
  }, [client]);
}
