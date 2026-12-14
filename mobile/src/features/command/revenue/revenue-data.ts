/**
 * Maple's revenue page (GET /api/v1/command/revenue/) as the design's Platform Revenue, Escrow & Commission Ledger
 * draws it: the month's settlement batches as the design's rows, the six tiles with the change since last month, the
 * summary and commission panels, the payment methods' shares and twelve months of charts in billions. The API's
 * figures already include what the page brought forward from before its records. Amounts are whole shillings.
 */
import type { RevenueBooks } from '@/features/command/views/RevenueViews';
import { shortUgx } from '@/features/command/logic/overview';
import { Maple } from '@/constants/maple';
import { dayLabel } from '@/lib/day-label';
import { csv } from '@/lib/files/csv';
import type { components } from '@/lib/api/schema';
import type { KpiData } from '@/mock/command-center/shared';

export type RevenueApi = components['schemas']['MapleRevenue'];
type Totals = RevenueApi['totals'];

const BILLION = 1_000_000_000;
export const REVENUE_TABS = ['Settlement Batches', 'Escrow & Teacher Liabilities', 'Maple Revenue Ledger', 'Teacher Payouts', 'Platform Fees', 'Transactions'];

/** The design's payment methods, in its order and colours; each provider falls under one. */
const METHODS: readonly { label: string; color: string; providers: readonly string[] }[] = [
  { label: 'Mobile Money (MoMo)', color: Maple.blue, providers: ['MTN MoMo', 'Airtel Money', 'Mobile Money'] },
  { label: 'Card Payments (Stripe)', color: Maple.successText, providers: ['Stripe', 'Card'] },
  { label: 'Flutterwave', color: Maple.blue, providers: ['Flutterwave'] },
  { label: 'Paystack', color: Maple.warning, providers: ['Paystack'] },
  { label: 'Bank Transfer', color: Maple.blueLine, providers: ['Bank Transfer'] },
];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthName = (ym: string) => MONTHS[Number(ym.slice(5, 7)) - 1];

/** "Oct 1, 2026 – Oct 31, 2026" for 2026-10. */
export function rangeOf(ym: string): string {
  const y = Number(ym.slice(0, 4));
  const m = Number(ym.slice(5, 7));
  const last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  return `${dayLabel(`${ym}-01`)} – ${dayLabel(last)}`;
}

/** The month a range the page offers stands for: "Oct 1, 2026 – Oct 31, 2026" is 2026-10. */
export function monthOfRange(range: string): string {
  const first = new Date(`${range.split(' – ')[0]} UTC`);
  return `${first.getUTCFullYear()}-${String(first.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** The smallest tidy number at or above v (1, 1.25, 1.5, 2, 2.5, 3, 4, 5 or 7.5 times a power of ten), for a chart's top. */
export function niceMax(v: number): number {
  if (v <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(v));
  const step = [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 7.5, 10].find((s) => s * power >= v - 1e-9) ?? 10;
  return Number((step * power).toPrecision(6));
}

/** A change from last month as the design writes it ("28%"), and whether it fell. */
function change(now: number, before: number): Pick<KpiData, 'delta' | 'down'> {
  if (!before) return {};
  const d = Math.round(((now - before) / before) * 100);
  return d < 0 ? { delta: `${Math.abs(d)}%`, down: true } : { delta: `${d}%` };
}

function tiles(t: Totals, p: Totals): KpiData[] {
  return [
    { label: 'Total GMV', value: shortUgx(t.gross), ...change(t.gross, p.gross), caption: 'vs. last month', icon: 'database', tone: 'blue' },
    { label: 'Maple Net Revenue', value: shortUgx(t.maple), ...change(t.maple, p.maple), caption: 'vs. last month', icon: 'chart', tone: 'green' },
    { label: 'Teacher Escrow Liability', value: shortUgx(t.escrow), ...change(t.escrow, p.escrow), caption: 'pending/held for payouts', icon: 'shield', tone: 'purple' },
    { label: 'Marketplace Commission', value: shortUgx(t.maple), caption: 'effective commission rate', icon: 'percent', tone: 'orange' },
    { label: 'BYOS Revenue (0%)', value: 'UGX 0', caption: 'of total GMV', icon: 'cap', tone: 'blue' },
    { label: 'Total Transactions', value: t.transactions.toLocaleString('en-US'), ...change(t.transactions, p.transactions), caption: 'vs. last month', icon: 'doc', tone: 'orange' },
  ];
}

function methods(api: RevenueApi): RevenueBooks['methods'] {
  const total = api.batches.reduce((s, b) => s + b.gross, 0);
  if (!total) return [];
  const known = new Set(METHODS.flatMap((m) => m.providers));
  const shares = METHODS.map((m) => ({ label: m.label, color: m.color, value: api.batches.filter((b) => m.providers.includes(b.provider)).reduce((s, b) => s + b.gross, 0) }));
  const others = [...new Set(api.batches.map((b) => b.provider).filter((p) => !known.has(p)))].map((p) => ({
    label: p,
    color: Maple.faint,
    value: api.batches.filter((b) => b.provider === p).reduce((s, b) => s + b.gross, 0),
  }));
  return [...shares, ...others].filter((m) => m.value > 0).map((m) => ({ label: m.label, color: m.color, pct: Math.round((m.value / total) * 100) }));
}

const billions = (n: number) => n / BILLION;

export function revenueBooks(api: RevenueApi): RevenueBooks & { ranges: readonly string[]; range: string } {
  const t = api.totals;
  const h = api.history;
  const breakdown = {
    months: h.map((m) => monthName(m.month)),
    escrow: h.map((m) => billions(m.escrow)),
    maple: h.map((m) => billions(m.maple)),
    fees: h.map((m) => billions(m.fees)),
    byos: h.map((m) => billions(m.byos)),
  };
  const marketVsByos = {
    months: breakdown.months,
    market: h.map((m) => billions(m.gross)),
    byos: breakdown.byos,
    commission: h.map((m) => (m.gross ? Math.round((m.maple / m.gross) * 100) : 0)),
  };
  const ranges = api.months.includes(api.month) ? api.months : [api.month, ...api.months];
  return {
    batches: api.batches.map((b, i) => ({ n: i + 1, id: b.reference, provider: b.provider, date: dayLabel(b.day), txns: b.transactions, gross: b.gross, fees: b.fees, escrow: b.escrow, maple: b.maple, status: b.status })),
    revenueStats: tiles(t, api.previous),
    month: {
      label: `${monthName(api.month)} ${api.month.slice(0, 4)}`,
      gross: t.gross,
      fees: t.fees,
      escrow: t.escrow,
      net: t.maple,
      commissionRate: t.gross ? Math.round((t.maple / t.gross) * 1000) / 10 : 0,
      marketplaceTxns: t.transactions,
      byosTxns: t.byos_transactions,
    },
    gmv: shortUgx(t.gross),
    breakdown,
    breakdownMax: niceMax(Math.max(0, ...h.map((m) => billions(m.escrow + m.maple + m.fees + m.byos)))),
    methods: methods(api),
    marketVsByos,
    marketMax: niceMax(Math.max(0, ...h.map((m) => billions(Math.max(m.gross, m.byos))))),
    revenueTabs: REVENUE_TABS,
    ranges: [...new Set(ranges)].sort().reverse().map(rangeOf),
    range: rangeOf(api.month),
  };
}

/** The batches as the ledger export writes them, one per row, in shillings. */
export function revenueCsv(rows: readonly RevenueBooks['batches'][number][]): string {
  return csv([
    ['Batch ID', 'Provider', 'Settlement Date', 'Transactions', 'Gross (UGX)', 'Fees (UGX)', 'Escrow (UGX)', 'Maple (UGX)', 'Status'],
    ...rows.map((b) => [b.id, b.provider, b.date, b.txns, b.gross, b.fees, b.escrow, b.maple, b.status]),
  ]);
}
