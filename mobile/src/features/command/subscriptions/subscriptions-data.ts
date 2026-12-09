/**
 * Maple's subscriptions (GET /api/v1/command/subscriptions/) as the design's Subscription Management page draws
 * them: the six tiles with their changes on last month, the plans and subscriptions as the design's rows (pictures
 * from the API), the platform's totals, twelve months of MRR and ARR ÷ 12 in millions, this month's and this year's
 * recurring revenue, and the activity at Kampala times. The API's figures already include what the platform brought
 * forward from before the records held here. Amounts are whole shillings.
 */
import type { SubLine, SubsActivity, SubsBooks } from '@/features/command/finance/SubscriptionsViews';
import { num, ugx } from '@/features/command/finance/FinParts';
import type { Kpi } from '@/features/command/kit/CmdParts';
import type { components } from '@/lib/api/schema';
import type { PlanRow } from '@/mock/command-center/pf-subscriptions';

export type SubscriptionsApi = components['schemas']['CommandSubscriptions'];
export type ApiSubscription = components['schemas']['CommandSubscription'];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MILLION = 1_000_000;
const KAMPALA = 'Africa/Kampala';
const CYCLE: Readonly<Record<SubLine['billing'], number>> = { Monthly: 1, Termly: 4, Annual: 12 };
/** The design's activity icons for what happened. */
const ICON: Readonly<Record<SubscriptionsApi['activity'][number]['kind'], SubsActivity['icon']>> = {
  upgrade: 'arrowUp', created: 'userPlus', cancelled: 'close', suspended: 'close',
  downgrade: 'sync', renewed: 'sync', recovered: 'sync', retry: 'sync', reminder: 'sync',
};

export function subscriptionRow(s: ApiSubscription, base: string): SubLine {
  return {
    id: String(s.id),
    ref: s.reference,
    subscriber: s.name,
    kind: s.payer === 'school' ? 'School' : 'Learner',
    plan: s.plan,
    billing: s.billing,
    start: s.started_on,
    nextRenewal: s.renews_on,
    status: s.status,
    failedAttempts: s.failed_attempts,
    ...(s.ends_on ? { endsOn: s.ends_on } : {}),
    ...(s.cancel_reason ? { cancelReason: s.cancel_reason } : {}),
    ...(s.photo_url ? { avatar: `${base}${s.photo_url}` } : {}),
  };
}

export function planRow(p: SubscriptionsApi['plans'][number]): PlanRow {
  return { id: p.id, name: p.name, type: p.payer === 'school' ? 'School' : 'Learner', price: p.monthly_ugx, limit: p.summary || '—', subscribers: p.subscribers };
}

/** The change on last month as the tile shows it ("6.8%", turned down for a fall); none without last month's figure. */
function change(now: number, before: number): Pick<Kpi, 'delta' | 'down'> {
  if (!before) return {};
  const pct = ((now - before) / before) * 100;
  return pct < 0 ? { delta: `${Math.abs(pct).toFixed(1)}%`, down: true } : { delta: `${pct.toFixed(1)}%` };
}

const share = (n: number, of: number) => `(${of ? ((n / of) * 100).toFixed(1) : '0.0'}%)`;
const millions = (n: number) => Math.round(n / (MILLION / 10)) / 10;

const kampalaDay = (at: Date) => at.toLocaleDateString('en-CA', { timeZone: KAMPALA });
const dayBefore = (iso: string) => new Date(Date.parse(`${iso}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

/** When something happened, as the design writes it: the time today, "Yesterday", or the date. */
function when(at: string, today: string): string {
  const d = new Date(at);
  const day = kampalaDay(d);
  if (day === today) return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: KAMPALA });
  if (day === dayBefore(today)) return 'Yesterday';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: KAMPALA });
}

export function subscriptionsBooks(api: SubscriptionsApi, base: string): SubsBooks {
  const f = api.figures;
  const before = f.last_month;
  const stats: Kpi[] = [
    { label: 'Total Active Subscriptions', value: num(f.active), ...change(f.active, before.active), icon: 'people', tone: 'blue' },
    { label: 'Monthly Recurring Revenue (MRR)', value: ugx(f.mrr_ugx), ...change(f.mrr_ugx, before.mrr_ugx), icon: 'layers', tone: 'green' },
    { label: 'Annual Recurring Revenue (ARR)', value: ugx(f.arr_ugx), ...change(f.arr_ugx, before.arr_ugx), icon: 'chart', tone: 'purple' },
    { label: 'Renewals Due (Next 30 Days)', value: num(f.renewals_due), icon: 'sync', tone: 'orange', valueTone: 'orange' },
    { label: 'Payment Failures', value: num(f.failed), caption: share(f.failed, f.active), icon: 'alert', tone: 'red', valueTone: 'red' },
    { label: 'Cancellations (This Month)', value: num(f.cancelled), caption: share(f.cancelled, f.active), icon: 'close', tone: 'grey' },
  ];
  return {
    TODAY: api.as_of,
    stats,
    totals: { active: f.active, mrr: f.mrr_ugx, schools: f.schools, learners: f.learners, renewals: f.renewals_due, failed: f.failed, cancelled: f.cancelled, trialsEnding: f.trials_ending },
    plans: api.plans.map(planRow),
    subs: api.subscriptions.map((s) => subscriptionRow(s, base)),
    trend: {
      labels: api.trend.map((m) => MONTHS[Number(m.period.slice(5, 7)) - 1] ?? m.period),
      mrr: api.trend.map((m) => millions(m.mrr_ugx)),
      arr: api.trend.map((m) => millions(m.arr_ugx)),
    },
    revenue: { 'This Month': api.revenue.month, 'Year to Date': api.revenue.year },
    activity: api.activity.map((a) => ({ text: a.note, when: when(a.at, api.as_of), icon: ICON[a.kind] })),
  };
}

const cell = (v: string | number) => {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** The subscriptions as CSV, with each plan's name and what each cycle charges (nothing during a trial). */
export function subscriptionsCsv(rows: readonly SubLine[], plans: readonly PlanRow[]): string {
  const lines = rows.map((s) => {
    const plan = plans.find((p) => p.id === s.plan);
    const amount = s.status === 'Trial' ? 0 : (plan?.price ?? 0) * CYCLE[s.billing];
    return [s.ref, s.subscriber, s.kind, plan?.name ?? s.plan, s.billing, s.start, s.nextRenewal, s.status, s.failedAttempts, amount].map(cell).join(',');
  });
  return ['Reference,Subscriber,Type,Plan,Billing,Start,Next Renewal,Status,Failed Attempts,Amount (UGX)', ...lines].join('\n');
}
