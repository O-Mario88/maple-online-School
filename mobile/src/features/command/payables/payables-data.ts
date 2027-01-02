/**
 * Maple's teacher payables register (GET /api/v1/command/teacher-payables/) as the design's Teacher Payables &
 * Liability Register draws it: the six tiles with earnings and payouts against the same days last year, the platform
 * totals, the trend in millions for each range, the teachers as the design's rows (pictures from the API) and the
 * payout batches. The API's figures already include what the platform brought forward from before the records held
 * here. Amounts are whole shillings.
 */
import { AWAITING_2ND, type AwaitingPayout, type PayableLine, type PayablesBooks, type PayoutBatchLine } from '@/features/command/finance/PayablesViews';
import { ugx } from '@/features/command/finance/FinParts';
import type { Kpi } from '@/features/command/kit/CmdParts';
import { awaiting, eligibility, owed } from '@/features/command/logic/payables';
import type { components } from '@/lib/api/schema';
import { schoolDay } from '@/lib/format/dates';

export type PayablesApi = components['schemas']['TeacherPayablesPage'];
export type ApiPayableTeacher = components['schemas']['PayableTeacher'];
type ApiMonth = PayablesApi['trend'][number];

const MILLION = 1_000_000;
const SHOWN_MONTHS = 10;
const QUARTER = 3;
const LAST_10 = 'Last 10 Months';

/** A change as the design writes it ("18.4%"), with whether it fell. */
function change(now: number, before: number): Pick<Kpi, 'delta' | 'down'> {
  if (!before) return {};
  const d = ((now - before) / before) * 100;
  return { delta: `${Math.abs(d).toFixed(1)}%`, down: d < 0 };
}

const batchDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

function trendOf(months: readonly ApiMonth[]) {
  return {
    labels: months.map((m) => m.label),
    earnings: months.map((m) => m.earnings_ugx / MILLION),
    payouts: months.map((m) => m.payouts_ugx / MILLION),
    outstanding: months.map((m) => m.outstanding_ugx / MILLION),
  };
}

export function payableRow(t: ApiPayableTeacher, base: string): PayableLine {
  return {
    id: t.code,
    apiId: t.id,
    name: t.name,
    subject: t.subject,
    sessions: t.sessions,
    earned: t.earned_ugx,
    paid: t.paid_ugx,
    reserve: t.reserve_ugx,
    dispute: t.dispute_ugx,
    ...(t.hold ? { hold: t.hold } : {}),
    photo: t.photo_url ? `${base}${t.photo_url}` : undefined,
    method: t.method,
  };
}

export function payablesBooks(api: PayablesApi, base: string): PayablesBooks {
  const f = api.figures;
  const month = Number(api.as_of.slice(5, 7));
  const year = api.as_of.slice(0, 4);
  const ranges = {
    [LAST_10]: trendOf(api.trend.slice(-SHOWN_MONTHS)),
    'This Quarter': trendOf(api.trend.slice(-(((month - 1) % QUARTER) + 1))),
    'Year to Date': trendOf(api.trend.filter((m) => m.month.startsWith(year))),
  };
  return {
    teachers: api.teachers.map((t) => payableRow(t, base)),
    tpStats: [
      { label: 'Total Earned (YTD)', value: ugx(f.earned_ugx), ...change(f.earned_ugx, f.previous_earned_ugx), icon: 'layers', tone: 'purple' },
      { label: 'Paid to Teachers', value: ugx(f.paid_ugx), ...change(f.paid_ugx, f.previous_paid_ugx), icon: 'wallet', tone: 'green' },
      { label: 'Awaiting Release', value: ugx(f.awaiting_ugx), icon: 'clock', tone: 'orange' },
      { label: 'Reserves / Holds', value: ugx(f.reserve_ugx), icon: 'shield', tone: 'blue' },
      { label: 'Disputes', value: ugx(f.dispute_ugx), icon: 'alert', tone: 'red', valueTone: 'red' },
      { label: 'Total Liability', value: ugx(f.liability_ugx), icon: 'calculator', tone: 'purple' },
    ],
    tpTotals: { teachers: f.teachers, awaiting: f.awaiting_ugx, reserve: f.reserve_ugx, dispute: f.dispute_ugx, eligible: f.eligible, pending: f.pending, onHold: f.on_hold },
    tpTrend: ranges[LAST_10],
    tpRanges: ranges,
    tpBatches: batches(api),
  };
}

/** A batch waiting for its second approver, as the page offers it. */
export const awaitingPayout = (a: PayablesApi['awaiting_batches'][number]): AwaitingPayout => ({
  id: a.id, total: a.total_ugx, by: a.requested_by, second: a.second_approver, forMe: a.for_me, channel: a.channel,
});

/** The payout batches, each waiting for its second approver showing Awaiting 2nd; a selection waiting (no scheduled
 * batch) is its own row. */
function batches(api: PayablesApi): readonly PayoutBatchLine[] {
  const waiting = api.awaiting_batches;
  const scheduled = api.batches.map((b): PayoutBatchLine => {
    const a = waiting.find((x) => x.batch === b.reference);
    const row: PayoutBatchLine = { id: b.reference, teachers: b.teachers, amount: b.amount_ugx, date: batchDate(b.scheduled_on), status: b.status };
    return a ? { ...row, status: AWAITING_2ND, awaiting: awaitingPayout(a) } : row;
  });
  const selections = waiting
    .filter((a) => !a.batch)
    .map((a): PayoutBatchLine => ({
      id: `AW-${a.id}`, teachers: a.teachers, amount: a.total_ugx, date: batchDate(schoolDay(a.requested_at)), status: AWAITING_2ND, awaiting: awaitingPayout(a),
    }));
  return [...selections, ...scheduled];
}

const cell = (v: string | number) => {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** The register's rows as CSV. */
export function payablesCsv(rows: readonly PayableLine[]): string {
  const lines = rows.map((t) => [t.name, t.id, t.subject, t.sessions, t.earned, t.paid, awaiting(t), t.reserve, t.dispute, owed(t), eligibility(t)].map(cell).join(','));
  return ['Teacher,Teacher ID,Subject,Classes,Earned (UGX),Paid (UGX),Awaiting Release (UGX),Reserve (UGX),Dispute (UGX),Balance (UGX),Status', ...lines].join('\n');
}
