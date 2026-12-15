/**
 * Maps Maple Command › Finance › Settlement Reconciliation Go API payloads
 * (`GET /api/v1/command/settlements/`) onto the shape expected by `SettlementsDesk` / `SettlementsPhone`.
 */
import { ugx } from '@/features/command/finance/FinKit';
import type { SettlementsPaymentsData } from '@/features/command/finance/SettlementsViews';
import type { Kpi } from '@/features/command/kit/CmdParts';
import type { BatchRow } from '@/mock/command-center/pf-payments';

export interface ApiSettlementBatch {
  id: string;
  provider: string;
  period: string;
  transactions: number;
  gross: number;
  fees: number;
  refunds: number;
  deposit: number | null;
  resolved: boolean;
  resolution_note?: string;
  escalated: boolean;
}

export interface ApiSettlementsPage {
  batches: ApiSettlementBatch[];
  totals: {
    expected: number;
    deposits: number;
    reconciled: number;
    unreconciled: number;
    provider_fees: number;
    refunds: number;
    batches: number;
    exceptions: number;
    auto_matched: number;
    matched_pct: number;
  };
  flow: {
    labels: string[];
    expected: number[];
    deposit: number[];
    reconciled: number[];
  };
  recon_parts: { label: string; value: number; color: string }[];
  top_differences: { label: string; amount: number; icon: string }[];
  breakdown: { label: string; pct: number; color: string }[];
  provider_counts: { label: string; count: number }[];
  provider_colors: Record<string, string>;
  bank_accounts: string[];
  activity_log: string[];
  synced: boolean;
  ranges: string[];
}

const VALID_ICONS = new Set(['building', 'undo', 'help'] as const);
type DiffIcon = 'building' | 'undo' | 'help';

export function settlementsFromApi(api: ApiSettlementsPage): {
  payments: SettlementsPaymentsData;
  synced: boolean;
  activityLog: readonly string[];
  ranges: readonly string[];
} {
  const t = api.totals;
  const exp = Math.max(1, t.expected);
  const pct = (n: number) => `${((n / exp) * 100).toFixed(1)}%`;

  const batches: BatchRow[] = (api.batches ?? []).map((b) => ({
    id: b.id,
    provider: b.provider,
    period: b.period,
    transactions: b.transactions,
    gross: b.gross,
    fees: b.fees,
    refunds: b.refunds,
    deposit: b.deposit,
    resolved: b.resolved,
  }));

  const settlementStats: Kpi[] = [
    { label: 'Expected Settlements', value: ugx(t.expected), icon: 'layers', tone: 'green' },
    { label: 'Bank Deposits (Actual)', value: ugx(t.deposits), caption: `${pct(t.deposits)} of expected`, icon: 'building', tone: 'blue', valueTone: 'green' },
    { label: 'Reconciled', value: ugx(t.reconciled), caption: pct(t.reconciled), icon: 'check', tone: 'green', valueTone: 'green' },
    { label: 'Unreconciled Differences', value: ugx(t.unreconciled), icon: 'alert', tone: 'orange', valueTone: 'red' },
    { label: 'Provider Fees & Deductions', value: ugx(t.provider_fees), icon: 'database', tone: 'purple' },
    { label: 'Refunds & Chargebacks', value: ugx(t.refunds), icon: 'sync', tone: 'red', valueTone: 'red' },
  ];

  const topDifferences = (api.top_differences ?? []).map((d) => ({
    label: d.label,
    amount: d.amount,
    icon: (VALID_ICONS.has(d.icon as DiffIcon) ? d.icon : 'building') as DiffIcon,
  }));

  return {
    payments: {
      batches,
      settlementTotals: {
        expected: t.expected,
        deposits: t.deposits,
        reconciled: t.reconciled,
        unreconciled: t.unreconciled,
        batches: t.batches,
        exceptions: t.exceptions,
        autoMatched: t.auto_matched,
        matchedPct: t.matched_pct,
      },
      settlementStats,
      flow: api.flow ?? { labels: [], expected: [], deposit: [], reconciled: [] },
      reconParts: api.recon_parts ?? [],
      topDifferences,
      breakdown: api.breakdown ?? [],
      providerCounts: api.provider_counts ?? [],
      providerColor: api.provider_colors ?? {},
      bankAccounts: api.bank_accounts ?? [],
    },
    synced: Boolean(api.synced),
    activityLog: api.activity_log ?? [],
    ranges: api.ranges?.length ? api.ranges : ['Oct 1 – Oct 31, 2026', 'Sep 1 – Sep 30, 2026'],
  };
}
