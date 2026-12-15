/**
 * Maps Maple Command › Platform Revenue, Escrow & Commission Ledger API responses
 * (`GET /api/v1/command/revenue/`) onto the shape expected by `RevenueDesk` / `RevenuePhone`,
 * and builds CSV exports for the settlement ledger and teacher escrow report.
 */
import { Maple } from '@/constants/maple';
import type { Kpi } from '@/features/command/kit/CmdParts';
import type { BatchStatus } from '@/features/command/logic/finance';
import type { RevenueBatchRow, RevenueFinance, RevenueProvider } from '@/features/command/views/RevenueViews';

export interface ApiRevenueBatch {
  n: number;
  id: string;
  provider: RevenueProvider;
  date: string;
  txns: number;
  gross: number;
  fees: number;
  escrow: number;
  maple: number;
  status: BatchStatus;
}

export interface ApiRevenueOctober {
  gross: number;
  fees: number;
  escrow: number;
  commission_rate: number;
  marketplace_txns: number;
  byos_txns: number;
}

export interface ApiRevenueDeltas {
  gmv_pct: number;
  net_pct: number;
  escrow_pct: number;
  txns_pct: number;
}

export interface ApiRevenuePage {
  batches: ApiRevenueBatch[];
  october: ApiRevenueOctober;
  deltas: ApiRevenueDeltas;
  breakdown: {
    months: string[];
    escrow: number[];
    maple: number[];
    fees: number[];
    byos: number[];
  };
  market_vs_byos: {
    months: string[];
    market: number[];
    byos: number[];
    commission: number[];
  };
  methods: { label: string; pct: number; color_key: string }[];
  revenue_tabs: string[];
  ranges: string[];
}

const METHOD_COLORS: Readonly<Record<string, string>> = {
  blue: Maple.blue,
  green: Maple.successText,
  warning: Maple.warning,
  blueLine: Maple.blueLine,
};

function shortMoney(ugxAmount: number): string {
  if (Math.abs(ugxAmount) >= 1_000_000_000) {
    return `UGX ${(ugxAmount / 1_000_000_000).toFixed(2)}B`;
  }
  if (Math.abs(ugxAmount) >= 1_000_000) {
    return `UGX ${(ugxAmount / 1_000_000).toFixed(1)}M`;
  }
  return `UGX ${Math.round(ugxAmount).toLocaleString('en-US')}`;
}

export function revenueBooks(api: ApiRevenuePage): { finance: RevenueFinance; ranges: readonly string[] } {
  const oct = api.october ?? { gross: 0, fees: 0, escrow: 0, commission_rate: 0, marketplace_txns: 0, byos_txns: 0 };
  const d = api.deltas ?? { gmv_pct: 0, net_pct: 0, escrow_pct: 0, txns_pct: 0 };
  const net = oct.gross - oct.fees - oct.escrow;
  const totalTxns = oct.marketplace_txns + oct.byos_txns;

  const revenueStats: readonly Kpi[] = [
    { label: 'Total GMV', value: shortMoney(oct.gross), delta: `${d.gmv_pct}%`, caption: 'vs. last month', icon: 'database', tone: 'blue' },
    { label: 'Maple Net Revenue', value: shortMoney(net), delta: `${d.net_pct}%`, caption: 'vs. last month', icon: 'chart', tone: 'green' },
    { label: 'Teacher Escrow Liability', value: shortMoney(oct.escrow), delta: `${d.escrow_pct}%`, caption: 'pending/held for payouts', icon: 'shield', tone: 'purple' },
    { label: 'Marketplace Commission', value: shortMoney(net), caption: 'effective commission rate', icon: 'percent', tone: 'orange' },
    { label: 'BYOS Revenue (0%)', value: 'UGX 0', caption: 'of total GMV', icon: 'cap', tone: 'blue' },
    { label: 'Total Transactions', value: totalTxns.toLocaleString('en-US'), delta: `${d.txns_pct}%`, caption: 'vs. last month', icon: 'doc', tone: 'orange' },
  ];

  const batches: readonly RevenueBatchRow[] = (api.batches ?? []).map((b) => ({
    n: b.n,
    id: b.id,
    provider: b.provider,
    date: b.date,
    txns: b.txns,
    gross: b.gross,
    fees: b.fees,
    escrow: b.escrow,
    maple: b.maple,
    status: b.status,
  }));

  const finance: RevenueFinance = {
    batches,
    revenueStats,
    october: {
      gross: oct.gross,
      fees: oct.fees,
      escrow: oct.escrow,
      commissionRate: oct.commission_rate,
      marketplaceTxns: oct.marketplace_txns,
      byosTxns: oct.byos_txns,
    },
    breakdown: {
      months: api.breakdown?.months ?? [],
      escrow: api.breakdown?.escrow ?? [],
      maple: api.breakdown?.maple ?? [],
      fees: api.breakdown?.fees ?? [],
      byos: api.breakdown?.byos ?? [],
    },
    marketVsByos: {
      months: api.market_vs_byos?.months ?? [],
      market: api.market_vs_byos?.market ?? [],
      byos: api.market_vs_byos?.byos ?? [],
      commission: api.market_vs_byos?.commission ?? [],
    },
    methods: (api.methods ?? []).map((m) => ({
      label: m.label,
      pct: m.pct,
      color: METHOD_COLORS[m.color_key] ?? Maple.blue,
    })),
    revenueTabs: api.revenue_tabs?.length
      ? api.revenue_tabs
      : ['Settlement Batches', 'Escrow & Teacher Liabilities', 'Maple Revenue Ledger', 'Teacher Payouts', 'Platform Fees', 'Transactions'],
  };

  const ranges = api.ranges?.length
    ? api.ranges
    : ['Oct 1 – Oct 31, 2026', 'Sep 1 – Sep 30, 2026', 'Last 90 Days', 'Year to Date (2026)'];

  return { finance, ranges };
}

function csvCell(v: string | number): string {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function revenueLedgerCsv(batches: readonly RevenueBatchRow[]): string {
  const header = ['#', 'Batch ID', 'Provider', 'Settlement Date', 'Txns', 'Gross (UGX)', 'Fees (UGX)', 'Escrow (UGX)', 'Maple (UGX)', 'Status'];
  return [
    header.map(csvCell).join(','),
    ...batches.map((b) => [b.n, b.id, b.provider, b.date, b.txns, b.gross, b.fees, b.escrow, b.maple, b.status].map(csvCell).join(',')),
  ].join('\n');
}

export function payoutReportCsv(batches: readonly RevenueBatchRow[]): string {
  const providers = ['Stripe', 'Flutterwave', 'Paystack', 'MTN MoMo', 'Airtel Money'] as const;
  const header = ['Provider', 'Batches', 'Transactions', 'Gross (UGX)', 'Fees (UGX)', 'Teacher Escrow Held (UGX)', 'Maple Net (UGX)'];
  const rows = providers.map((p) => {
    const sub = batches.filter((b) => b.provider === p);
    const sum = (pick: (b: RevenueBatchRow) => number) => sub.reduce((s, b) => s + pick(b), 0);
    return [p, sub.length, sum((b) => b.txns), sum((b) => b.gross), sum((b) => b.fees), sum((b) => b.escrow), sum((b) => b.maple)].map(csvCell).join(',');
  });
  return [header.map(csvCell).join(','), ...rows].join('\n');
}
