/**
 * The Student Ledger design (school admin › Student Ledger) on the Go API: a learner's term ledger mapped onto the
 * shape the design's LedgerDesk and LedgerPhone draw, so the real page is the design itself.
 */
import type { IconName } from '@/lib/icons';
import type { Tone } from '@/features/portal/tokens';
import type { components } from '@/lib/api/schema';
import { monthDayYear } from '@/lib/format/dates';
import { coverSource } from '@/lib/library/library';
import type { LedgerTx } from '@/mock/school-admin';

type ApiLedger = components['schemas']['StudentLedger'];

/** The design's tabs, kept as it draws them. */
export const LEDGER_TABS: readonly string[] = ['Ledger', 'Invoices & Receipts', 'Payments', 'Adjustments', 'Statements', 'Reconciliation', 'Audit Log'];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const THOUSAND = 1000;
const CHART_STEP = 100;
const RECENT = 4;
const PERCENT = 100;

export interface LedgerRecent {
  title: string;
  body: string;
  when: string;
  amount: string;
  type: string;
  tone: Tone;
  icon: IconName;
}

export interface LedgerShape {
  student: { name: string; adm: string; code: string; cls: string; type: string; avatar: { uri: string } | null };
  totals: { fees: number; paid: number; outstanding: number; adjusted: number; refunded: number };
  tabs: readonly string[];
  breakdown: { n: number; item: string; amount: number; paid: number; status: string }[];
  trend: { labels: string[]; payments: number[]; outstanding: number[] };
  transactions: LedgerTx[];
  phoneRecent: LedgerRecent[];
}

const grouped = (n: number) => Math.round(n).toLocaleString('en-US');
const thousands = (minor: number) => Math.round(minor / THOUSAND);

/** The ledger's postings as the design's transaction rows, numbered in order. */
function ledgerTxs(api: ApiLedger): LedgerTx[] {
  return api.transactions.map((t, i) => ({
    n: i + 1,
    date: monthDayYear(t.date),
    desc: t.description,
    type: t.type,
    method: t.method,
    ref: t.reference,
    debit: t.debit_minor,
    credit: t.credit_minor,
    balance: t.balance_minor,
    by: t.by,
  }));
}

/** One posting as a row of the phone's Recent Transactions. */
function recentRow(t: LedgerTx): LedgerRecent {
  const amount = t.credit ? `+ ${grouped(t.credit)}` : `- ${grouped(t.debit)}`;
  const base = { when: t.date, type: t.type };
  if (t.type === 'Invoice') {
    const term = /\(([^)]+)\)$/.exec(t.desc)?.[1] ?? t.ref;
    return { ...base, title: `Invoice ${t.ref}`, body: term, amount, tone: 'blue', icon: 'doc' };
  }
  if (t.type === 'Adjustment') return { ...base, title: 'Adjustment', body: t.desc, amount: `- ${grouped(t.credit)}`, tone: 'purple', icon: 'megaphone' };
  if (t.type === 'Reversal') return { ...base, title: t.desc, body: t.ref, amount, tone: 'orange', icon: 'sync' };
  if (t.method.startsWith('MTN')) return { ...base, title: 'Mobile Money Payment', body: `MTN • Ref: ${t.ref}`, amount, tone: 'orange', icon: 'wallet' };
  if (t.method.startsWith('Airtel')) return { ...base, title: 'Mobile Money Payment', body: `Airtel • Ref: ${t.ref}`, amount, tone: 'red', icon: 'wallet' };
  if (t.method === 'Bank Transfer') return { ...base, title: 'Bank Transfer', body: t.ref, amount, tone: 'green', icon: 'doc' };
  return { ...base, title: t.desc, body: t.ref, amount, tone: 'green', icon: 'wallet' };
}

/** The phone's Recent Transactions: the latest postings, newest first. */
export function phoneRecent(txs: readonly LedgerTx[]): LedgerRecent[] {
  return txs
    .filter((t) => t.type !== 'Balance')
    .slice(-RECENT)
    .reverse()
    .map(recentRow);
}

/** A share of the fees, as the totals' percent and bar show it. */
export function ledgerPercent(part: number, whole: number): { label: string; value: number } {
  if (whole <= 0) return { label: '0%', value: 0 };
  const pct = Math.round((part / whole) * PERCENT);
  return { label: `${pct}%`, value: pct / PERCENT };
}

/** The Payment Trend's top: the largest month, rounded up to a hundred thousand, so every bar fits. */
export function ledgerTrendMax(trend: LedgerShape['trend']): number {
  const top = Math.max(0, ...trend.payments, ...trend.outstanding);
  return Math.max(CHART_STEP, Math.ceil(top / CHART_STEP) * CHART_STEP);
}

/** The API's ledger as the design's. */
export function ledgerDesign(api: ApiLedger, apiBase: string): LedgerShape {
  const s = api.student;
  const transactions = ledgerTxs(api);
  return {
    student: { name: s.name, adm: s.admission, code: s.admission, cls: s.class, type: s.residence === 'boarding' ? 'Boarder' : 'Day Scholar', avatar: coverSource(s.photo_url, apiBase) },
    totals: { fees: api.totals.fees_minor, paid: api.totals.paid_minor, outstanding: api.totals.outstanding_minor, adjusted: api.totals.adjusted_minor, refunded: api.totals.refunded_minor },
    tabs: LEDGER_TABS,
    breakdown: api.breakdown.map((b, i) => ({ n: i + 1, item: b.item, amount: b.amount_minor, paid: b.paid_minor, status: b.status })),
    trend: {
      labels: api.trend.map((m) => MONTHS[Number(m.month.slice(5, 7)) - 1] ?? m.month),
      payments: api.trend.map((m) => thousands(m.paid_minor)),
      outstanding: api.trend.map((m) => thousands(m.outstanding_minor)),
    },
    transactions,
    phoneRecent: phoneRecent(transactions),
  };
}

/** A class's short name for the phone ("Primary 4A" → "P4A", "Senior 2" → "S2"). */
export function classShort(cls: string): string {
  const m = /^(Primary|Senior)\s+(\S+)$/i.exec(cls.trim());
  return m ? `${m[1][0].toUpperCase()}${m[2]}` : cls;
}
