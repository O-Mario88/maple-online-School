/**
 * Subscription & Billing's calls to the Go API (/api/v1/schools/{school}/subscription/): the page, the billing
 * details, a plan change, a request for extra seats, and an invoice's PDF and payment link. Each answers in the API's
 * own words when it is refused, and reloads the page when it went through.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';

type ApiBilling = components['schemas']['SchoolBilling'];

const LOAD_FAILED = 'Could not load your subscription.';
export const SEND_FAILED = 'That didn’t go through. Please try again.';

const key = (school: number) => ['school', school, 'subscription'] as const;
const detailOf = (error: unknown): string => (error as { detail?: string } | undefined)?.detail ?? SEND_FAILED;

export function useSchoolSubscription(school: number) {
  return useQuery({
    queryKey: key(school),
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/schools/{school}/subscription/', { params: { path: { school } } });
      if (error || !data) throw new Error(LOAD_FAILED);
      return data;
    },
  });
}

/** An answer: the data, or why the API refused. */
export interface Answer<T> {
  data?: T;
  error?: string;
}

export interface SubscriptionActions {
  saveBilling: (b: ApiBilling) => Promise<Answer<unknown>>;
  change: (planId: string) => Promise<Answer<{ kind: string; charge_now_ugx: number }>>;
  seats: () => Promise<Answer<{ detail?: string }>>;
  pdf: (number: string) => Promise<Answer<ArrayBuffer>>;
  link: (number: string) => Promise<Answer<{ path: string; url: string }>>;
}

export function useSubscriptionActions(school: number): SubscriptionActions {
  const client = useQueryClient();
  return useMemo<SubscriptionActions>(() => {
    const done = async <T>(answer: Promise<{ data?: T; error?: unknown; response: Response }>, reload = true): Promise<Answer<T>> => {
      try {
        const { data, error, response } = await answer;
        if (error || !response.ok || data === undefined) return { error: detailOf(error) };
        if (reload) await client.invalidateQueries({ queryKey: key(school) });
        return { data };
      } catch {
        return { error: SEND_FAILED };
      }
    };
    const path = { path: { school } };
    const invoice = (number: string) => ({ params: { path: { school, number } } });
    return {
      saveBilling: (b) => done(api.PUT('/api/v1/schools/{school}/subscription/billing/', { params: path, body: b })),
      change: (planId) => done(api.POST('/api/v1/schools/{school}/subscription/change/', { params: path, body: { plan_id: planId } })),
      seats: () => done(api.POST('/api/v1/schools/{school}/subscription/seats/', { params: path }), false),
      pdf: (number) => done(api.GET('/api/v1/schools/{school}/subscription/invoices/{number}/pdf/', { ...invoice(number), parseAs: 'arrayBuffer' }), false),
      link: (number) => done(api.POST('/api/v1/schools/{school}/subscription/invoices/{number}/link/', invoice(number)), false),
    };
  }, [client, school]);
}
