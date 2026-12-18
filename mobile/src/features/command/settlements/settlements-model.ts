/**
 * The Settlements page's figures (Maple Command › Finance › Settlements), read from Maple's settlement batches on
 * the Go API (GET /api/v1/command/settlements/?month=YYYY-MM): each provider's day of money in clearing, what it
 * should deposit, what reached the bank and the difference, and the month's totals the page's cards show.
 */
import type { components } from '@/lib/api/schema';

export type ApiSettlements = components['schemas']['MapleSettlements'];
type ApiBatch = ApiSettlements['batches'][number];

export type BatchStatus = 'Reconciled' | 'Pending match' | 'Variance';

export const TABS = ['Overview', 'Provider settlements', 'Reconciliation', 'Differences & exceptions', 'Payout batches', 'Refunds & chargebacks', 'Bank deposits', 'History'] as const;
export const STATUSES = ['All statuses', 'Reconciled', 'Pending match', 'Variance'] as const;
export const ALL_PROVIDERS = 'All providers';
/** The providers the page always offers a chip for, in the mockup's order; others follow as they appear. */
export const KNOWN_PROVIDERS = ['MTN MoMo', 'Airtel Money', 'Flutterwave', 'Stripe'] as const;

/**
 * The month's answer, checked before the page draws it: an answer without its lists (a sample build with no sample of
 * it, or an API out of step with the app) throws, so the page shows its error line instead of crashing.
 */
export function checkedSettlements(data: unknown): ApiSettlements {
  const page = data as Partial<ApiSettlements> | null;
  const whole =
    !!page && Array.isArray(page.batches) && Array.isArray(page.history) && Array.isArray(page.months) && Array.isArray(page.bank_accounts);
  if (!whole) throw new Error('The settlement batches came back incomplete.');
  return page as ApiSettlements;
}

export interface SettlementRow {
  ref: string;
  provider: string;
  day: string;
  dayLabel: string;
  payments: number;
  gross: number;
  fees: number;
  refunds: number;
  expected: number;
  matched: number | null;
  /** What reached the bank less what was expected; null until a deposit is matched. */
  difference: number | null;
  status: BatchStatus;
  bankAccount: string;
  resolved: boolean;
  note: string;
  escalated: boolean;
  escalationNote: string;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] as const;
const MINUS = '–';

/** "12 Dec" from "2026-12-12". */
export function dayLabel(iso: string): string {
  const [, m, d] = iso.split('-').map(Number);
  return `${d} ${(MONTHS[(m ?? 1) - 1] ?? '').slice(0, 3)}`;
}

/** "December 2026" from "2026-12". */
export function monthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return `${MONTHS[(m ?? 1) - 1]} ${y}`;
}

/** "25,000,000". */
export const num = (n: number): string => Math.abs(Math.round(n)).toLocaleString('en-US');

/** A difference with its sign: "–250,000", "+50,000", "0". */
export function signed(n: number): string {
  if (n === 0) return '0';
  return `${n < 0 ? MINUS : '+'}${num(n)}`;
}

function trim(n: number): string {
  return (Math.round(n * 10) / 10).toString();
}

/** A headline figure: "UGX 120M", "UGX 109.8M", "–UGX 200K". */
export function compact(n: number): string {
  const a = Math.abs(n);
  const sign = n < 0 ? MINUS : '';
  if (a >= 1e9) return `${sign}UGX ${trim(a / 1e9)}B`;
  if (a >= 1e6) return `${sign}UGX ${trim(a / 1e6)}M`;
  if (a >= 1e3) return `${sign}UGX ${trim(a / 1e3)}K`;
  return `${sign}UGX ${Math.round(a)}`;
}

export function statusOf(b: ApiBatch): BatchStatus {
  if (b.deposit == null) return 'Pending match';
  return b.deposit === b.expected || b.resolved ? 'Reconciled' : 'Variance';
}

/** A batch reference's number: 1042 from "ST-1042". */
const refNumber = (ref: string) => Number(ref.replace(/\D/g, '')) || 0;

/** The month's batches, newest first (by day, then by reference). */
export function rowsOf(api: ApiSettlements): SettlementRow[] {
  const newest = [...api.batches].sort((a, b) => b.day.localeCompare(a.day) || refNumber(b.reference) - refNumber(a.reference));
  return newest.map((b) => ({
    ref: b.reference,
    provider: b.provider,
    day: b.day,
    dayLabel: dayLabel(b.day),
    payments: b.transactions,
    gross: b.gross,
    fees: b.fees,
    refunds: b.refunds,
    expected: b.expected,
    matched: b.deposit ?? null,
    difference: b.deposit == null ? null : b.deposit - b.expected,
    status: statusOf(b),
    bankAccount: b.bank_account,
    resolved: b.resolved,
    note: b.note,
    escalated: b.escalated,
    escalationNote: b.escalation_note,
  }));
}

const sum = (rows: readonly SettlementRow[], f: (r: SettlementRow) => number) => rows.reduce((n, r) => n + f(r), 0);

export interface Overview {
  expected: number;
  deposits: number;
  pending: number;
  netVariance: number;
  counts: { reconciled: number; pending: number; exceptions: number; total: number };
  flow: { gross: number; fees: number; refunds: number; expected: number };
  /** Each provider's unresolved difference, largest first, with its share of them all. */
  top: readonly { provider: string; amount: number; share: number }[];
}

const TOP_DIFFERENCES = 3;

export function overview(rows: readonly SettlementRow[]): Overview {
  const count = (s: BatchStatus) => rows.filter((r) => r.status === s).length;
  const open = new Map<string, number>();
  for (const r of rows) {
    if (r.status === 'Variance' && r.difference) open.set(r.provider, (open.get(r.provider) ?? 0) + r.difference);
  }
  const all = [...open.values()].reduce((n, v) => n + Math.abs(v), 0);
  return {
    expected: sum(rows, (r) => r.expected),
    deposits: sum(rows, (r) => r.matched ?? 0),
    pending: sum(rows, (r) => (r.matched === null ? r.expected : 0)),
    netVariance: sum(rows, (r) => r.difference ?? 0),
    counts: { reconciled: count('Reconciled'), pending: count('Pending match'), exceptions: count('Variance'), total: rows.length },
    flow: { gross: sum(rows, (r) => r.gross), fees: sum(rows, (r) => r.fees), refunds: sum(rows, (r) => r.refunds), expected: sum(rows, (r) => r.expected) },
    top: [...open.entries()]
      .filter(([, v]) => v !== 0)
      .sort(([, a], [, b]) => Math.abs(b) - Math.abs(a))
      .slice(0, TOP_DIFFERENCES)
      .map(([provider, amount]) => ({ provider, amount, share: all ? Math.abs(amount) / all : 0 })),
  };
}

/** What each tab lists: the batches still to reconcile, those with a difference, those with refunds, and so on. */
const IN_TAB: Readonly<Record<string, (r: SettlementRow) => boolean>> = {
  Reconciliation: (r) => r.status !== 'Reconciled',
  'Differences & exceptions': (r) => r.status === 'Variance',
  'Payout batches': (r) => r.matched !== null,
  'Refunds & chargebacks': (r) => r.refunds > 0,
  'Bank deposits': (r) => r.matched !== null,
};

export interface View {
  tab: string;
  provider: string;
  query: string;
  status: string;
}

export function shownIn(rows: readonly SettlementRow[], v: View): SettlementRow[] {
  const q = v.query.trim().toLowerCase();
  const inTab = IN_TAB[v.tab] ?? (() => true);
  return rows.filter(
    (r) =>
      inTab(r) &&
      (v.provider === ALL_PROVIDERS || r.provider === v.provider) &&
      (v.status === STATUSES[0] || r.status === v.status) &&
      (!q || `${r.ref} ${r.provider} ${r.note} ${r.escalationNote}`.toLowerCase().includes(q)),
  );
}

/** The provider chips: the four the mockup shows, then any other provider on the page. */
export function providersOf(rows: readonly SettlementRow[]): string[] {
  const seen = rows.map((r) => r.provider).filter((p) => !(KNOWN_PROVIDERS as readonly string[]).includes(p));
  return [...KNOWN_PROVIDERS, ...new Set(seen)];
}

export interface Review {
  kind: 'Shortfall' | 'Excess';
  amount: number;
  account: string;
  option: 'Provider deduction' | 'Unidentified receipt';
}

/** What resolving a batch's difference posts: a shortfall is the provider's deduction, an excess waits in 2190. */
export function toReview(r: SettlementRow): Review {
  const d = r.difference ?? 0;
  return d < 0
    ? { kind: 'Shortfall', amount: -d, account: '5010 · Payment Gateway Fees', option: 'Provider deduction' }
    : { kind: 'Excess', amount: d, account: '2190 · Unidentified Receipts', option: 'Unidentified receipt' };
}
