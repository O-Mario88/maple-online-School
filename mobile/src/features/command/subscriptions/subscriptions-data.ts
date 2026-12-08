/**
 * Maple Command's subscriptions (GET /api/v1/command/subscriptions/) as the page shows them: payers counted
 * by standing, each plan with its price and how many pay for it, and each payer's plan and standing.
 */
import type { Kpi } from '@/features/command/kit/CmdParts';
import type { Tone } from '@/features/portal/tokens';
import type { components } from '@/lib/api/schema';
import { formatMoney } from '@/lib/finance/fees';

export type SubscriptionsApi = components['schemas']['CommandSubscriptions'];
type Payer = SubscriptionsApi['plans'][number]['payer'];
type Phase = SubscriptionsApi['subscriptions'][number]['phase'];

export interface PlanRow {
  key: string;
  name: string;
  payer: string;
  price: string;
  paying: string;
  onSale: boolean;
}

export interface PayerRow {
  key: string;
  name: string;
  payer: string;
  plan: string;
  status: string;
  tone: Tone;
  when: string;
}

export interface SubscriptionsView {
  kpis: Kpi[];
  plans: PlanRow[];
  subscriptions: PayerRow[];
}

const PAYERS: Readonly<Record<Payer, string>> = { learner: 'Learner', teacher: 'Teacher', school: 'School' };
const PLAN_FOR: Readonly<Record<Payer, string>> = { learner: 'Learners', teacher: 'Teachers', school: 'Schools' };
const PHASES: Readonly<Record<Phase, { status: string; tone: Tone }>> = {
  paid: { status: 'Paid', tone: 'green' },
  trial: { status: 'Free month', tone: 'blue' },
  locked: { status: 'Free month ended', tone: 'red' },
};
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

/** "28 Dec 2026" from a calendar date (YYYY-MM-DD). */
function dayLabel(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

function whenOf(s: SubscriptionsApi['subscriptions'][number]): string {
  if (s.phase === 'paid') return `Paid until ${dayLabel(s.paid_until)}`;
  return s.phase === 'trial' ? `Free month ends ${dayLabel(s.trial_ends)}` : `Free month ended ${dayLabel(s.trial_ends)}`;
}

export function subscriptionsFromApi(api: SubscriptionsApi): SubscriptionsView {
  const count = (n: number) => n.toLocaleString('en-US');
  return {
    kpis: [
      { label: 'Paying', value: count(api.counts.paid), icon: 'check', tone: 'green', caption: 'on a plan today' },
      { label: 'In Their Free Month', value: count(api.counts.trial), icon: 'clock', tone: 'blue', caption: 'everything open until it ends' },
      { label: 'Free Month Ended', value: count(api.counts.locked), icon: 'lock', tone: 'red', caption: 'free tier only until they pay' },
      { label: 'Plans on Sale', value: count(api.plans.filter((p) => p.active).length), icon: 'layers', tone: 'purple', caption: 'for learners, teachers and schools' },
    ],
    plans: api.plans.map((p) => ({
      key: p.id,
      name: p.name,
      payer: PLAN_FOR[p.payer],
      price: `${formatMoney(p.monthly_minor, p.currency)}${p.payer === 'school' ? ' a learner' : ''} a month`,
      paying: count(p.paying),
      onSale: p.active,
    })),
    subscriptions: api.subscriptions.map((s) => ({
      key: String(s.id),
      name: s.name,
      payer: PAYERS[s.payer],
      plan: s.plan || 'No plan yet',
      ...PHASES[s.phase],
      when: whenOf(s),
    })),
  };
}
