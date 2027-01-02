/**
 * Learners' own Maple plans, each paid from the phone of whoever pays: what the Go API answers for a school, the
 * words the pages show, and asking for the payments. The school never sees or types a PIN.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';

import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import { CYCLE_OF, lengthOf } from '@/lib/billing';
import { dayMonthYear } from '@/lib/format/dates';

export type LearnerPlans = components['schemas']['SchoolLearnerPlans'];
export type LearnerPlan = components['schemas']['SchoolLearnerPlan'];
export type Billing = 'Monthly' | 'Termly' | 'Annual';

/** A plan and how long it is paid for. */
export interface Choice {
  plan: string;
  billing: Billing;
}
export interface Asked extends Choice {
  learner_id: number;
}

/** What the pages do about learners' plans: null when it went through, or why it didn't. */
export interface PlansCalls {
  /** One learner's plan, or why it couldn't be read. */
  load: (learner: number) => Promise<LearnerPlans | string>;
  setPhone: (learner: number, phone: string) => Promise<string | null>;
  ask: (asked: readonly Asked[]) => Promise<string | null>;
}

export interface PlansDesk extends PlansCalls {
  page: LearnerPlans | null;
  failed: boolean;
  retry: () => void;
}

/** The API takes this many learners at a time. */
const AT_A_TIME = 50;
/** How often the page looks again while somebody is entering their PIN. */
const WAITING_MS = 5000;
const SEND_FAILED = 'That didn’t go through. Please try again.';
const TERM: Billing = 'Termly';

const A: Readonly<Record<Billing, string>> = { Monthly: 'a month', Termly: 'a term', Annual: 'a year' };
const SHORT: Readonly<Record<Billing, string>> = { Monthly: 'one month', Termly: 'one term', Annual: 'one year' };

export const money = (currency: string, amount: number) => `${currency} ${amount.toLocaleString('en-US')}`;

/** "+256772410226" as people there write it: "0772 410 226". */
export const localPhone = (phone: string) => phone.replace(/^\+\d{3}(\d{3})(\d{3})(\d{3})$/, '0$1 $2 $3');

/** The plans with what each costs for the length chosen: "Basic · UGX 216,000 a term". */
export const planPicks = (page: LearnerPlans, billing: Billing) =>
  page.plans.map((p) => ({ key: p.id, label: `${p.name} · ${money(page.currency, priceOf(page, { plan: p.id, billing }))} ${A[billing]}` }));

/** The lengths a plan is sold for, with what each saves. */
export const lengthsOf = (page: LearnerPlans, plan: string) =>
  (page.plans.find((p) => p.id === plan)?.prices ?? []).map((x) => lengthOf(x.billing as Billing, CYCLE_OF[x.billing], x.off));

/** The cheapest plan for a term, until the school chooses. */
export const firstChoice = (page: LearnerPlans): Choice => ({ plan: page.plans[0]?.id ?? '', billing: TERM });

export const priceOf = (page: LearnerPlans, c: Choice) => page.plans.find((p) => p.id === c.plan)?.prices.find((x) => x.billing === c.billing)?.amount ?? 0;

/** "Basic, one term" */
export const choiceName = (page: LearnerPlans, c: Choice) => `${page.plans.find((p) => p.id === c.plan)?.name ?? 'No plan'}, ${SHORT[c.billing]}`;

/** What the row is about: the plan last asked for or paid, or the one the school would ask for now. */
export function choiceOf(l: LearnerPlan, chosen: Choice): Choice {
  const known = l.status === 'paid' || l.status === 'waiting' || l.status === 'not_paid';
  return known && l.plan && l.billing ? { plan: l.plan, billing: l.billing as Billing } : chosen;
}

export const STATUS_TONE = { paid: 'green', waiting: 'orange', not_paid: 'grey', not_asked: 'grey', no_phone: 'orange' } as const;

export function statusWords(l: LearnerPlan): string {
  switch (l.status) {
    case 'paid':
      return `Paid to ${dayMonthYear(l.paid_until ?? '')}`;
    case 'waiting':
      return 'Waiting for the PIN';
    case 'not_paid':
      return 'Not paid yet';
    case 'no_phone':
      return 'Phone number missing';
    default:
      return 'Not asked yet';
  }
}

/** Whether the school has asked for any payment yet. */
export const anyAsked = (page: LearnerPlans | null) => page?.learners.some((l) => ['paid', 'waiting', 'not_paid'].includes(l.status)) ?? false;

/** "3 of 6 plans are paid. The others stay on the Free plan until they are." */
export function paidLine(page: LearnerPlans): string {
  const paid = page.learners.filter((l) => l.status === 'paid').length;
  const all = page.learners.length;
  if (paid === all) return all === 1 ? 'The plan is paid.' : `All ${all} plans are paid.`;
  return `${paid} of ${all} ${all === 1 ? 'plan is' : 'plans are'} paid. The others stay on the Free plan until they are.`;
}

export const paymentsCount = (n: number) => `${n} ${n === 1 ? 'payment' : 'payments'}`;

/** The networks that can pay, in the school's country. */
export const networks = (page: LearnerPlans) => (page.currency === 'KES' ? 'Safaricom or Airtel' : 'MTN or Airtel');

/** A page whose one learner has changed. */
export const withLearner = (page: LearnerPlans, next: LearnerPlan): LearnerPlans => ({ ...page, learners: page.learners.map((l) => (l.id === next.id ? next : l)) });

const why = (error: unknown) => (error as { detail?: string } | undefined)?.detail ?? SEND_FAILED;

export const learnerPlansKey = (school: number) => ['school', school, 'learner-plans'] as const;

async function answered(call: () => Promise<{ data?: LearnerPlans; error?: unknown }>): Promise<LearnerPlans | string> {
  try {
    const { data, error } = await call();
    return data ?? why(error);
  } catch {
    return SEND_FAILED;
  }
}

/** The calls themselves, for a page that doesn't list every learner. */
export function plansCalls(school: number, changed: (page: LearnerPlans) => void): PlansCalls {
  const path = { school };
  const keep = (got: LearnerPlans | string) => {
    if (typeof got === 'string') return got;
    changed(got);
    return null;
  };
  return {
    load: (learner) => answered(() => api.GET('/api/v1/schools/{school}/learner-plans/', { params: { path, query: { learner } } })),
    setPhone: async (learner, phone) =>
      keep(await answered(() => api.PUT('/api/v1/schools/{school}/learner-plans/phones/{learner}/', { params: { path: { school, learner } }, body: { phone } }))),
    ask: async (asked) => {
      let refused: string | null = null;
      for (let at = 0; at < asked.length && !refused; at += AT_A_TIME) {
        const learners = asked.slice(at, at + AT_A_TIME);
        refused = keep(await answered(() => api.POST('/api/v1/schools/{school}/learner-plans/requests/', { params: { path }, body: { agreed: true, learners } })));
      }
      return refused;
    },
  };
}

/** Every learner's plan at a school; school 0 is one not made yet. */
export function useLearnerPlans(school: number): PlansDesk {
  const client = useQueryClient();
  const list = useQuery({
    queryKey: learnerPlansKey(school),
    enabled: school > 0,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/schools/{school}/learner-plans/', { params: { path: { school } } });
      if (error || !data) throw new Error('Could not load the learners’ plans.');
      return data;
    },
    refetchInterval: (q) => (q.state.data?.learners.some((l) => l.status === 'waiting') ? WAITING_MS : false),
  });
  const calls = useMemo(
    () =>
      plansCalls(school, (got) =>
        client.setQueryData<LearnerPlans>(learnerPlansKey(school), (was) => (was && got.learners.length === 1 ? withLearner(was, got.learners[0]) : got)),
      ),
    [client, school],
  );
  return { ...calls, page: list.data ?? null, failed: list.isError, retry: () => void list.refetch() };
}

const SAMPLE_NETWORK = (phone: string) => (/^0?7[05]|^0?74/.test(phone.replace(/\s/g, '')) ? 'Airtel' : 'MTN');

/** Design builds: the same step on a copy of the sample; a payment asked for stays waiting for the PIN. */
export function useSampleLearnerPlans(sample: LearnerPlans): PlansDesk {
  const [page, setPage] = useState(sample);
  const find = (id: number) => page.learners.find((l) => l.id === id);
  return {
    page,
    failed: false,
    retry: () => undefined,
    load: async (id) => ({ ...page, learners: [find(id) ?? page.learners[0]] }),
    setPhone: async (id, phone) => {
      const was = find(id);
      const digits = phone.replace(/\D/g, '');
      if (!was || !/^0?7\d{8}$/.test(digits)) return 'Type an MTN or Airtel number, such as 0772 410 226.';
      setPage((p) => withLearner(p, { ...was, phone: `+256${digits.slice(-9)}`, network: SAMPLE_NETWORK(phone), status: 'not_asked', can_ask: true }));
      return null;
    },
    ask: async (asked) => {
      setPage((p) => ({
        ...p,
        learners: p.learners.map((l) => {
          const a = asked.find((x) => x.learner_id === l.id);
          return a ? { ...l, status: 'waiting', plan: a.plan, billing: a.billing, amount: priceOf(p, a), can_ask: false } : l;
        }),
      }));
      return null;
    },
  };
}
