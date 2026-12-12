/**
 * The approved Settlement Reconciliation page's figures from Maple's settlement batches on the Go API
 * (GET /api/v1/command/settlements/): each day's money in Mobile Money or card clearing for one bank, what the
 * provider should deposit and what reached the bank. The tiles' labels, icons and colours are the approved design's,
 * kept here because real builds leave out `@/mock`.
 */
import { Maple } from '@/constants/maple';
import { expected, reconciledValue, reconStatus, reconSummary, variance } from '@/features/command/logic/payments';
import type { components } from '@/lib/api/schema';
import type * as Sample from '@/mock/command-center/pf-payments';
import type { KpiData } from '@/mock/command-center/shared';

export type ApiSettlements = components['schemas']['MapleSettlements'];
type BatchRow = Sample.BatchRow;

/** The design's tiles, rings and provider colours, without the sample's figures. */
const TILES: readonly KpiData[] = [
  { label: 'Expected Settlements', value: '', icon: 'layers', tone: 'green' },
  { label: 'Bank Deposits (Actual)', value: '', icon: 'building', tone: 'blue', valueTone: 'green' },
  { label: 'Reconciled', value: '', icon: 'check', tone: 'green', valueTone: 'green' },
  { label: 'Unreconciled Differences', value: '', icon: 'alert', tone: 'orange', valueTone: 'red' },
  { label: 'Provider Fees & Deductions', value: '', icon: 'database', tone: 'purple' },
  { label: 'Refunds & Chargebacks', value: '', icon: 'sync', tone: 'red', valueTone: 'red' },
];
const PARTS = [
  { label: 'Reconciled', color: Maple.successText },
  { label: 'Pending Match', color: Maple.warning },
  { label: 'Mismatch / Difference', color: Maple.error },
  { label: 'Under Investigation', color: Maple.blue },
] as const;
const PROVIDER_COLOR: Readonly<Record<string, string>> = { 'Mobile Money': Maple.warning, Card: Maple.blue, Others: Maple.faint };

/** What the page draws: the sample's own shape, so the design reads either. */
export interface SettlementsBooks {
  batches: readonly BatchRow[];
  settlementStats: readonly KpiData[];
  settlementTotals: typeof Sample.settlementTotals;
  bankAccounts: readonly string[];
  providerColor: Readonly<Record<string, string>>;
  flow: { labels: readonly string[]; expected: readonly number[]; deposit: readonly number[]; reconciled: readonly number[] };
  reconParts: readonly { label: string; value: number; color: string }[];
  topDifferences: readonly { label: string; amount: number; icon: 'building' | 'undo' | 'help' }[];
  breakdown: readonly { label: string; pct: number; color: string }[];
  providerCounts: readonly { label: string; count: number }[];
  /** The date-range box's choices; the sample's October when left out. */
  ranges?: readonly string[];
  /** Today as the page writes it in its history lines. */
  today?: string;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const MILLION = 1_000_000;
const TOP_DIFFERENCES = 4;

/** "Dec 10" from "2026-12-10". */
function shortDay(iso: string): string {
  const [, m, d] = iso.split('-').map(Number);
  return `${MONTHS[(m ?? 1) - 1]} ${d}`;
}

const longDay = (iso: string): string => `${shortDay(iso)}, ${iso.slice(0, 4)}`;
const ugx = (n: number): string => `UGX ${Math.round(n).toLocaleString('en-US')}`;
const pct = (n: number, of: number): number => (of ? Math.round((n / of) * 1000) / 10 : 0);

function tiles(list: readonly BatchRow[]): readonly KpiData[] {
  const s = reconSummary(list);
  const fees = list.reduce((n, b) => n + b.fees, 0);
  const refunds = list.reduce((n, b) => n + b.refunds, 0);
  const values = [
    { value: ugx(s.expected) },
    { value: ugx(s.deposits), caption: `${pct(s.deposits, s.expected)}% of expected` },
    { value: ugx(s.reconciled), caption: `${pct(s.reconciled, s.expected)}%` },
    { value: ugx(s.unreconciled) },
    { value: ugx(fees) },
    { value: ugx(refunds) },
  ];
  return TILES.map((k, i) => ({ ...k, ...values[i] }));
}

function flowOf(list: readonly BatchRow[], days: readonly string[]): SettlementsBooks['flow'] {
  const onDay = (day: string) => list.filter((b) => b.day === day);
  const sum = (day: string, f: (b: BatchRow) => number) => onDay(day).reduce((n, b) => n + f(b), 0) / MILLION;
  return {
    labels: days.map(shortDay),
    expected: days.map((d) => sum(d, expected)),
    deposit: days.map((d) => sum(d, (b) => b.deposit ?? 0)),
    reconciled: days.map((d) => sum(d, reconciledValue)),
  };
}

export function settlementsBooks(api: ApiSettlements): SettlementsBooks {
  const list: BatchRow[] = api.batches.map((b) => ({
    id: b.reference,
    provider: b.provider,
    period: shortDay(b.day),
    day: b.day,
    transactions: b.transactions,
    gross: b.gross,
    fees: b.fees,
    refunds: b.refunds,
    deposit: b.deposit ?? null,
    resolved: b.resolved,
    note: b.note || undefined,
  }));
  const s = reconSummary(list);
  const matched = list.filter((b) => b.deposit !== null).length;
  const providers = [...new Set(list.map((b) => b.provider))];
  const valueOf = (status: string, f: (b: BatchRow) => number) => list.filter((b) => reconStatus(b) === status).reduce((n, b) => n + f(b), 0);
  const parts = [
    list.reduce((n, b) => n + reconciledValue(b), 0),
    valueOf('Pending Match', expected),
    valueOf('Difference', (b) => Math.abs(variance(b))),
    valueOf('Investigate', (b) => Math.abs(variance(b))),
  ];
  const providerColor = PROVIDER_COLOR;
  const days = [...new Set(list.map((b) => b.day ?? ''))].sort();
  return {
    batches: list,
    settlementStats: tiles(list),
    settlementTotals: {
      expected: s.expected,
      deposits: s.deposits,
      reconciled: s.reconciled,
      unreconciled: s.unreconciled,
      batches: list.length,
      exceptions: s.exceptions,
      autoMatched: matched,
      matchedPct: pct(matched, list.length),
    },
    bankAccounts: api.bank_accounts,
    providerColor,
    flow: flowOf(list, days),
    reconParts: PARTS.map((p, i) => ({ ...p, value: parts[i] ?? 0 })),
    topDifferences: list
      .filter((b) => b.deposit !== null && !b.resolved && variance(b) !== 0)
      .sort((a, b) => Math.abs(variance(b)) - Math.abs(variance(a)))
      .slice(0, TOP_DIFFERENCES)
      .map((b) => ({ label: variance(b) < 0 ? 'Bank Deposit Shortage' : 'Bank Deposit Excess', amount: variance(b), icon: 'building' as const })),
    breakdown: providers.map((p) => ({
      label: p,
      pct: pct(list.filter((b) => b.provider === p).reduce((n, b) => n + expected(b), 0), s.expected),
      color: providerColor[p] ?? Maple.faint,
    })),
    providerCounts: providers.map((p) => ({ label: p, count: list.filter((b) => b.provider === p).length })),
    ranges: [`Up to ${longDay(api.as_of)}`],
    today: longDay(api.as_of),
  };
}
