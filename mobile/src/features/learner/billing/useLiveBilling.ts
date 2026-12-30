/**
 * The Billing & Subscriptions page on the API: the records the design draws (billing-from-api.ts) and what its
 * buttons do. Top-ups ask the provider to collect through the chosen method; numbers are saved, made primary and
 * removed on the API. A pass is bought through a saved method and counts once the provider confirms it; a cheaper
 * pass waits for the renewal date, and auto-renew turns off or on.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { api, API_URL } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import type { Cycle } from '@/lib/billing';
import { formatMoney } from '@/lib/finance/fees';
import { dayMonthYear } from '@/lib/format/dates';
import { useStudyCredits } from '@/lib/study-credits/queries';

import { type ApiAccess, type ApiPaymentMethod, type ApiPurchase, type ApiSiteBilling, billingFromApi } from './billing-from-api';
import type { BillingOps, Hub, Method } from './useBilling';

type ApiError = { detail?: string } | undefined;
/** The API's name for each billing cycle. */
const BILLING_OF: Readonly<Record<Cycle, 'Monthly' | 'Termly' | 'Annual'>> = { monthly: 'Monthly', term: 'Termly', annual: 'Annual' };
const detail = (error: unknown, fallback: string) => (error as ApiError)?.detail ?? fallback;

function useBillingRecords() {
  const site = useQuery({
    queryKey: ['billing', 'site'],
    queryFn: async (): Promise<ApiSiteBilling> => {
      const { data, error } = await api.GET('/api/v1/site/billing/');
      if (error || !data) throw new Error(detail(error, 'Could not load the Billing page.'));
      return data;
    },
  });
  const access = useQuery({
    queryKey: ['billing', 'access'],
    queryFn: async (): Promise<ApiAccess> => {
      const { data, error } = await api.GET('/api/v1/access/', { params: { query: { payer: 'learner' } } });
      if (error || !data) throw new Error(detail(error, 'Could not load your plan.'));
      return data;
    },
  });
  const methods = useQuery({
    queryKey: ['billing', 'methods'],
    queryFn: async (): Promise<ApiPaymentMethod[]> => {
      const { data, error } = await api.GET('/api/v1/payment-methods/');
      if (error || !data) throw new Error(detail(error, 'Could not load your payment methods.'));
      return data.methods;
    },
  });
  const purchases = useQuery({
    queryKey: ['billing', 'purchases'],
    queryFn: async (): Promise<ApiPurchase[]> => {
      const { data, error } = await api.GET('/api/v1/purchases/');
      if (error || !data) throw new Error(detail(error, 'Could not load your purchases.'));
      return data.purchases;
    },
  });
  return { site, access, methods, purchases };
}

/** What the page's buttons do on the API; each answers with what to tell the learner, or throws why it failed. */
function useBillingOps(): BillingOps {
  const client = useQueryClient();
  return useMemo<BillingOps>(() => {
    const refresh = () => Promise.all([client.invalidateQueries({ queryKey: ['billing'] }), client.invalidateQueries({ queryKey: ['study-credits'] }), client.invalidateQueries({ queryKey: ['access'] })]);
    return {
      topUp: async (amount: number, method: Method | undefined) => {
        if (!method) throw new Error('Add a mobile money number to pay with first.');
        const body =
          method.kind === 'card'
            ? { amount_ugx: amount, method: 'card' as const }
            : { amount_ugx: amount, method: method.kind === 'mtn' ? ('mtn_momo' as const) : ('airtel_money' as const), phone: method.sub.replace(/\s/g, '') };
        const { error } = await api.POST('/api/v1/study-credits/topups/', { body });
        if (error) throw new Error(detail(error, 'Could not start the top-up. Please try again.'));
        await refresh();
        return method.kind === 'card'
          ? `Your ${formatMoney(amount, 'UGX')} top-up is waiting for the card payment.`
          : `Approve the ${formatMoney(amount, 'UGX')} prompt on ${method.sub}. Your Study Credits show once it is confirmed.`;
      },
      addMethod: async (kind: 'mtn' | 'airtel', phone: string) => {
        const { data, error } = await api.POST('/api/v1/payment-methods/', { body: { kind, phone: phone.replace(/\s/g, '') } });
        if (error || !data) throw new Error(detail(error, 'Could not save that number.'));
        await refresh();
        return `${data.method.label} added`;
      },
      makePrimary: async (id: string) => {
        const { error } = await api.POST('/api/v1/payment-methods/{id}/primary/', { params: { path: { id } } });
        if (error) throw new Error(detail(error, 'Could not change your primary method.'));
        await refresh();
        return 'Your primary method is changed.';
      },
      payPlan: async (plan: string, cycle: Cycle, method: Method | undefined) => {
        if (!method) throw new Error('Add a mobile money number to pay with first.');
        const { data, error } = await api.POST('/api/v1/access/pass/', { body: { plan, billing: BILLING_OF[cycle], method_id: Number(method.id) } });
        if (error || !data) throw new Error(detail(error, 'Could not start paying for the pass. Please try again.'));
        await refresh();
        if (data.status === 'scheduled' && 'starts_on' in data) return `Your new pass starts on ${dayMonthYear(`${data.starts_on}T12:00:00+03:00`)}. No charge today.`;
        const amount = formatMoney(data.amount_ugx, 'UGX');
        return method.kind === 'card'
          ? `Your ${amount} pass is waiting for the card payment.`
          : `Approve the ${amount} prompt on ${method.sub}. Your pass changes once it is confirmed.`;
      },
      setAutoRenew: async (on: boolean) => {
        const { error } = await api.POST('/api/v1/access/auto-renew/', { body: { on } });
        if (error) throw new Error(detail(error, 'Could not change auto-renew.'));
        await refresh();
        return on ? 'Auto-renew is back on.' : 'Your pass stays active until its paid days end, then stops.';
      },
      removeMethod: async (id: string) => {
        const { error } = await api.DELETE('/api/v1/payment-methods/{id}/', { params: { path: { id } } });
        if (error) throw new Error(detail(error, 'Could not remove that method.'));
        await refresh();
        return 'Payment method removed.';
      },
    };
  }, [client]);
}

/** The signed-in learner's Billing page from the API: the hub once every record has loaded, and its buttons. */
export function useLiveBilling(): { hub: Hub | null; pending: boolean; error: Error | null; ops: BillingOps } {
  const me = useMe();
  const credits = useStudyCredits();
  const { site, access, methods, purchases } = useBillingRecords();
  const ops = useBillingOps();
  const hub = useMemo(() => {
    if (!me.data || !credits.data || !site.data || !access.data || !methods.data || !purchases.data) return null;
    return billingFromApi({
      apiBase: API_URL,
      learner: me.data.full_name,
      now: new Date(),
      site: site.data,
      access: access.data,
      credits: credits.data,
      methods: methods.data,
      purchases: purchases.data,
    });
  }, [me.data, credits.data, site.data, access.data, methods.data, purchases.data]);
  const all = [me, credits, site, access, methods, purchases];
  return { hub, pending: all.some((q) => q.isPending), error: all.find((q) => q.error)?.error ?? null, ops };
}
