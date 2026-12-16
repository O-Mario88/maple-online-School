/**
 * Maps Maple Command › Finance › Unit Economics & Profitability API responses
 * (`GET /api/v1/command/profitability/`) onto the shape expected by `ProfitabilityDesk` /
 * `ProfitabilityPhone`, and builds CSV exports for the profitability pack.
 */
import type { LedgerBooks } from '@/features/command/finance/LedgerViews';
import type { ProfitabilityOps } from '@/features/command/finance/ProfitabilityViews';
import { type ApiLedgerPage, ledgerBooks } from '@/features/command/ledger/ledger-data';
import { segmentTable, type SegmentWeights, type Totals, unitEconomics } from '@/features/command/logic/profitability';
import { profitAndLoss } from '@/features/command/logic/reports';
import { accountBalance } from '@/features/school/accounting/books';

export type ProfitDimKey = 'By Region' | 'By Curriculum' | 'By Subscription Plan' | 'By Channel';
export type ProfitCostIcon = 'cloud' | 'video' | 'sparkle' | 'wallet' | 'people' | 'database' | 'settings';

export interface ApiProfitLearners {
  paying: number;
  new_ytd: number;
  monthly_churn: number;
  months: number;
}

export interface ApiProfitSegment {
  name: string;
  revenue: number;
  direct: number;
  learners: number;
}

export interface ApiProfitCostPart {
  name: string;
  amount: number;
  icon: string;
}

export interface ApiProfitCostGroup {
  account: string;
  parts: ApiProfitCostPart[];
}

export interface ApiProfitCourse {
  name: string;
  learners: number;
  revenue: number;
  direct_ratio: number;
}

export interface ApiProfitTrend {
  labels: string[];
  revenue: number[];
  direct: number[];
}

export interface ApiProfitSummary {
  revenue: number;
  direct: number;
  acquisition: number;
  overhead: number;
  gross_profit: number;
  contribution: number;
  operating_profit: number;
  split_ties_to_ledger: boolean;
}

export interface ApiProfitabilityPage {
  ledger: ApiLedgerPage;
  learners: ApiProfitLearners;
  dimensions: Record<string, ApiProfitSegment[]>;
  cost_split: ApiProfitCostGroup[];
  courses: ApiProfitCourse[];
  profit_trend: ApiProfitTrend;
  periods: string[];
  summary: ApiProfitSummary;
}

export interface ProfitabilityBooks {
  ledger: LedgerBooks;
  ops: ProfitabilityOps;
  periods: readonly string[];
}

const VALID_ICONS = new Set<ProfitCostIcon>(['cloud', 'video', 'sparkle', 'wallet', 'people', 'database', 'settings']);

function mapSegments(rows: readonly ApiProfitSegment[] | undefined): readonly SegmentWeights[] {
  return (rows ?? []).map((r) => ({
    name: r.name,
    revenue: r.revenue,
    direct: r.direct,
    learners: r.learners,
  }));
}

export function profitabilityBooks(api: ApiProfitabilityPage): ProfitabilityBooks {
  const ledger = ledgerBooks(api.ledger);
  const ops: ProfitabilityOps = {
    learners: {
      paying: api.learners?.paying ?? 0,
      newYtd: api.learners?.new_ytd ?? 0,
      monthlyChurn: api.learners?.monthly_churn ?? 0,
      months: api.learners?.months ?? 10,
    },
    dimensions: {
      'By Region': mapSegments(api.dimensions?.['By Region']),
      'By Curriculum': mapSegments(api.dimensions?.['By Curriculum']),
      'By Subscription Plan': mapSegments(api.dimensions?.['By Subscription Plan']),
      'By Channel': mapSegments(api.dimensions?.['By Channel']),
    },
    costSplit: (api.cost_split ?? []).map((g) => ({
      account: g.account,
      parts: (g.parts ?? []).map((p) => ({
        name: p.name,
        amount: p.amount,
        icon: (VALID_ICONS.has(p.icon as ProfitCostIcon) ? p.icon : 'settings') as ProfitCostIcon,
      })),
    })),
    courses: (api.courses ?? []).map((c) => ({
      name: c.name,
      learners: c.learners,
      revenue: c.revenue,
      directRatio: c.direct_ratio,
    })),
    profitTrend: {
      labels: api.profit_trend?.labels ?? [],
      revenue: api.profit_trend?.revenue ?? [],
      direct: api.profit_trend?.direct ?? [],
    },
  };
  const periods = api.periods?.length ? api.periods : ['Jan 1 – Oct 31, 2026 (YTD)'];
  return { ledger, ops, periods };
}

function csvCell(v: string | number): string {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function profitabilityPackCsv(ledger: LedgerBooks, ops: ProfitabilityOps, period: string): string {
  const bal = (code: string) => accountBalance(code, ledger.entries, ledger.accounts);
  const pl = profitAndLoss(ledger.accounts, ledger.entries);
  const direct = pl.costOfSales + bal('6200') + bal('6210');
  const acquisition = bal('6300');
  const overhead = pl.operatingExpenses - bal('6200') - bal('6210') - acquisition;
  const totals: Totals = {
    revenue: pl.revenue,
    direct,
    acquisition,
    overhead,
    learners: ops.learners.paying || 1,
    newLearners: ops.learners.newYtd || 1,
    monthlyChurn: ops.learners.monthlyChurn || 0.01,
    months: ops.learners.months || 10,
  };
  const ue = unitEconomics(totals);
  const lines: string[] = [
    ['Section', 'Dimension', 'Item', 'Learners', 'Revenue (UGX)', 'Direct (UGX)', 'Gross Profit (UGX)', 'GM %', 'Contribution (UGX)', 'Operating Profit (UGX)', 'OM %']
      .map(csvCell)
      .join(','),
  ];

  const dims: readonly ProfitDimKey[] = ['By Region', 'By Curriculum', 'By Subscription Plan', 'By Channel'];
  for (const dim of dims) {
    const segs = ops.dimensions[dim];
    if (!segs.length) continue;
    for (const r of segmentTable(totals, segs)) {
      lines.push(
        ['Dimension', dim, r.name, r.learners, r.revenue, r.direct, r.grossProfit, r.grossMargin, r.contribution, r.operatingProfit, r.operatingMargin]
          .map(csvCell)
          .join(','),
      );
    }
  }

  for (const g of ops.costSplit) {
    for (const p of g.parts) {
      lines.push(['Cost Structure', g.account, p.name, '', '', p.amount, '', '', '', '', ''].map(csvCell).join(','));
    }
  }

  lines.push(['Unit Economics', period, 'ARPU (YTD)', ops.learners.paying, ue.arpu, ue.directPerLearner, ue.grossPerLearner, ue.grossMargin, '', ue.operatingPerLearner, ''].map(csvCell).join(','));
  lines.push(['Unit Economics', period, 'CAC / LTV / Ratio / Payback', ops.learners.newYtd, ue.ltv, ue.cac, '', ue.ltvToCac, '', '', ue.paybackMonths].map(csvCell).join(','));

  return lines.join('\n');
}
