/**
 * Live Go backend API contract, adapter, and React Query hooks for Learner Billing (/learn/billing).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { API_URL, session } from '@/lib/api/client';
import type { Cycle } from '@/lib/billing';

import { billingAsset, methodLogoFor } from './billingAssets';
import type { Hub, Method, Plan, PurchaseRow } from './useBilling';

export const LEARNER_BILLING_KEY = ['learner', 'billing'] as const;

export type ApiPlanId = Plan['id'];
export type ApiMethodKind = Method['kind'];

export interface ApiBillingHub {
  learner: string;
  today: string;
  sandbox: boolean;
  current: {
    plan: ApiPlanId;
    cycle: Cycle;
    renews: string;
    auto_renew: boolean;
  };
  pending: { plan: ApiPlanId; cycle: Cycle } | null;
  plans: {
    id: ApiPlanId;
    name: string;
    title: string;
    monthly: number;
    blurb: string;
    long: string;
    popular: boolean;
    features: { label: string; on: boolean }[];
  }[];
  included: string[];
  credits: {
    balance: number;
    used_this_month: number;
    packs: { credits: number; price: number }[];
    auto: { on: boolean; below: number; add: number };
  };
  methods: {
    id: string;
    kind: ApiMethodKind;
    label: string;
    sub: string;
    primary: boolean;
  }[];
  purchases: {
    id: string;
    title: string;
    category: 'pass' | 'credits' | 'bootcamp';
    amount: number;
    date: string;
    method: string;
    icon_key: string;
  }[];
  spend_bars: { label: string; pass: number; credits: number }[];
  referral: { reward: number; code: string };
}

export interface LiveBillingData {
  hub: Hub;
  pending: { plan: ApiPlanId; cycle: Cycle } | null;
  sandbox: boolean;
  spendBars: readonly { label: string; pass: number; credits: number }[];
}

export function billingHubFromApi(data: ApiBillingHub): LiveBillingData {
  const plans = data.plans.map((p) => ({
    id: p.id,
    name: p.name,
    title: p.title,
    monthly: p.monthly,
    blurb: p.blurb,
    long: p.long,
    popular: p.popular,
    icon: billingAsset(p.id, 'pro'),
    features: p.features,
  }));

  const methods: Method[] = data.methods.map((m) => ({
    id: m.id,
    kind: m.kind,
    label: m.label,
    sub: m.sub,
    logo: methodLogoFor(m.kind),
    primary: m.primary,
  }));

  const purchases: PurchaseRow[] = data.purchases.map((p) => ({
    id: p.id,
    title: p.title,
    amount: p.amount,
    date: p.date,
    method: p.method,
    icon: billingAsset(p.icon_key, 'buy-pass'),
  }));

  const hub: Hub = {
    learner: data.learner,
    today: data.today,
    current: {
      plan: data.current.plan,
      cycle: data.current.cycle,
      renews: data.current.renews,
      autoRenew: data.current.auto_renew,
    },
    plans,
    included: data.included,
    credits: {
      balance: data.credits.balance,
      usedThisMonth: data.credits.used_this_month,
      packs: data.credits.packs,
      auto: data.credits.auto,
    },
    methods,
    purchases,
    referral: data.referral,
    icons: {
      trophy: billingAsset('trophy'),
      wallet: billingAsset('wallet'),
      bolt: billingAsset('bolt'),
      gift: billingAsset('gift'),
      credits: billingAsset('buy-credits'),
      pass: billingAsset('buy-pass'),
    },
  };

  return {
    hub,
    pending: data.pending,
    sandbox: data.sandbox,
    spendBars: data.spend_bars,
  };
}

async function parseJson<T>(res: Response, fallback: string): Promise<T> {
  const body = (await res.json().catch(() => null)) as (T & { detail?: string }) | null;
  if (!res.ok || !body) throw new Error(body?.detail ?? fallback);
  return body;
}

function makeIdempotencyKey(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function useLearnerBillingQuery() {
  return useQuery({
    queryKey: LEARNER_BILLING_KEY,
    queryFn: async (): Promise<ApiBillingHub> => {
      const res = await session.fetch(new Request(`${API_URL}/api/v1/learner/billing/`));
      return parseJson<ApiBillingHub>(res, 'Could not load your billing details.');
    },
    staleTime: 30_000,
  });
}

export function useBillingPaymentMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (body: {
      type: 'plan' | 'credits';
      plan?: ApiPlanId;
      cycle?: Cycle;
      pack_index?: number;
      method_id: string;
    }) => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/learner/billing/payments/`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Idempotency-Key': makeIdempotencyKey(`bill-${body.type}`),
          },
          body: JSON.stringify(body),
        }),
      );
      return parseJson<{ receipt: ApiBillingHub['purchases'][number]; hub: ApiBillingHub }>(
        res,
        'Could not complete payment.',
      );
    },
    onSuccess: (data) => {
      client.setQueryData(LEARNER_BILLING_KEY, data.hub);
    },
  });
}

export function useBillingPlanSwitchMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (body: { plan: ApiPlanId; cycle: Cycle }) => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/learner/billing/plan-switch/`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }),
      );
      return parseJson<ApiBillingHub>(res, 'Could not schedule plan change.');
    },
    onSuccess: (hub) => {
      client.setQueryData(LEARNER_BILLING_KEY, hub);
    },
  });
}

export function useBillingPreferencesMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (body: { auto_renew?: boolean; auto_topup_on?: boolean }) => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/learner/billing/preferences/`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }),
      );
      return parseJson<ApiBillingHub>(res, 'Could not update billing preferences.');
    },
    onSuccess: (hub) => {
      client.setQueryData(LEARNER_BILLING_KEY, hub);
    },
  });
}

export function useBillingAddMethodMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (body: { kind: 'mtn' | 'airtel'; phone: string }) => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/learner/billing/methods/`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }),
      );
      return parseJson<{ method: ApiBillingHub['methods'][number]; hub: ApiBillingHub }>(
        res,
        'Could not save payment method.',
      );
    },
    onSuccess: (data) => {
      client.setQueryData(LEARNER_BILLING_KEY, data.hub);
    },
  });
}

export function useBillingSetPrimaryMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/learner/billing/methods/${encodeURIComponent(id)}/primary/`, {
          method: 'POST',
        }),
      );
      return parseJson<ApiBillingHub>(res, 'Could not update primary method.');
    },
    onSuccess: (hub) => {
      client.setQueryData(LEARNER_BILLING_KEY, hub);
    },
  });
}

export function useBillingDeleteMethodMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/learner/billing/methods/${encodeURIComponent(id)}/`, {
          method: 'DELETE',
        }),
      );
      return parseJson<ApiBillingHub>(res, 'Could not remove payment method.');
    },
    onSuccess: (hub) => {
      client.setQueryData(LEARNER_BILLING_KEY, hub);
    },
  });
}
