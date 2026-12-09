/**
 * Maple's payouts page (GET /api/v1/command/payouts/) as the design's Teacher Payout Approvals, Disbursals & Dispute
 * Center draws it: the queue as the design's rows with each teacher's picture, the six tiles and the summary with
 * last month's change, the sparklines, the transfers, retries and disputes at Kampala times, the tabs' counts and the
 * refunds. The API's figures already include what the platform brought forward from before its records. Amounts are
 * whole shillings.
 */
import type { PayoutLine, PayoutsBooks } from '@/features/command/views/PayoutsViews';
import { shortUgx } from '@/features/command/logic/overview';
import { Maple } from '@/constants/maple';
import type { KpiData } from '@/mock/command-center/shared';
import type { components } from '@/lib/api/schema';

export type PayoutsApi = components['schemas']['PayoutsPage'];
type Figures = PayoutsApi['figures'];

const KAMPALA = 'Africa/Kampala';
const PAYOUT_TABS = ['Approval Queue', 'Disbursement Tracking', 'Retry Queue', 'Refunds', 'Disputes', 'Reports'];

/** "Oct 31, 09:24 AM", or with the year ("Oct 30, 2026 04:15 PM"), in Kampala. */
function kampala(iso: string, withYear = false): string {
  const at = new Date(iso);
  const day = at.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(withYear ? { year: 'numeric' } : {}), timeZone: KAMPALA });
  const time = at.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true, timeZone: KAMPALA });
  return `${day}${withYear ? ' ' : ', '}${time}`;
}

/** A change from last month as the sample writes it ("+5%", "-12%"), and whether it fell. */
function change(now: number, before: number): Pick<KpiData, 'delta' | 'down'> {
  if (!before) return {};
  const d = Math.round(((now - before) / before) * 100);
  return d < 0 ? { delta: `-${Math.abs(d)}%`, down: true } : { delta: `+${d}%` };
}

const count = (n: number) => n.toLocaleString('en-US');

function tiles(f: Figures): KpiData[] {
  return [
    { label: 'Total Teachers', value: count(f.teachers), ...change(f.teachers, f.previous_teachers), caption: 'vs. last month', icon: 'people', tone: 'blue' },
    { label: 'Approved Payouts', value: count(f.approved), ...change(f.approved, f.previous_approved), caption: 'vs. last month', icon: 'check', tone: 'green' },
    { label: 'Total Payout Amount', value: shortUgx(f.approved_ugx), ...change(f.approved_ugx, f.previous_approved_ugx), caption: 'vs. last month', icon: 'wallet', tone: 'purple' },
    { label: 'Pending Approvals', value: count(f.pending), ...change(f.pending, f.previous_pending), caption: 'vs. last month', icon: 'clock', tone: 'orange' },
    { label: 'Retry Queue', value: count(f.retrying), ...change(f.retrying, f.previous_retrying), caption: 'needs attention', icon: 'sync', tone: 'green' },
    { label: 'Disputes', value: count(f.disputes), ...change(f.disputes, f.previous_disputes), caption: 'open cases', icon: 'alert', tone: 'red' },
  ];
}

function summary(api: PayoutsApi): PayoutsBooks['summary'] {
  const f = api.figures;
  const row = (label: string, now: number, before: number, color: string, values: readonly number[]) => ({
    label,
    value: shortUgx(now),
    delta: change(now, before).delta ?? '',
    color,
    values: [...values],
  });
  return [
    row('Total Approved', f.approved_ugx, f.previous_approved_ugx, Maple.blue, api.sparks.approved),
    row('Pending Approval', f.pending_ugx, f.previous_pending_ugx, Maple.warning, api.sparks.pending),
    row("Today's Disbursals", f.today_ugx, f.previous_today_ugx, Maple.successText, api.sparks.today),
  ];
}

export function payoutsBooks(api: PayoutsApi, base: string): PayoutsBooks {
  const f = api.figures;
  return {
    payouts: api.queue.map((p, i) => ({
      n: i + 1,
      id: p.reference,
      teacher: p.teacher,
      school: p.school,
      amount: p.amount_ugx,
      method: p.method,
      risk: p.risk,
      submitted: kampala(p.submitted_at),
      avatar: p.photo_url ? `${base}${p.photo_url}` : undefined,
      approvals: p.approvals,
      status: p.status,
    })),
    payoutStats: tiles(f),
    payoutTabs: PAYOUT_TABS,
    admins: api.admins,
    summary: summary(api),
    disbursements: api.disbursements.map((d) => ({ when: kampala(d.at, true), amount: d.amount_ugx, method: d.method, status: d.status, ref: d.reference })),
    retries: api.retries.map((r) => ({ id: r.txn, amount: r.amount_ugx, attempts: r.attempts, next: kampala(r.next_at), status: r.status === 'Manual Review' ? 'Manual Review' : 'Scheduled' })),
    disputes: api.disputes.map((d) => ({ id: d.reference, issue: d.issue, status: d.status, opened: kampala(d.opened_at) })),
    payoutCounts: { transfers: f.transfers, retrying: f.retrying, disputes: f.disputes },
    refundCounts: { total: f.refunds, completed: f.refunds_completed, processing: f.refunds_processing, waiting: f.refunds_waiting },
  };
}

const cell = (v: string | number) => {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** The approval queue as CSV. */
export function payoutsCsv(rows: readonly PayoutLine[]): string {
  const lines = rows.map((p) => [p.id, p.teacher, p.school, p.amount, p.method, p.risk, p.status, p.submitted, p.approvals.join(' & ')].map(cell).join(','));
  return ['Reference,Teacher,School,Amount (UGX),Method,Risk,Status,Submitted,Approved by', ...lines].join('\n');
}
