/**
 * Maps GET /api/v1/command/reports/ onto the approved ReportsViews shape and builds the CSV statements pack.
 */
import type { GeneratedReport, ReportKind } from '@/features/command/logic/reports';
import { accountBalance } from '@/features/school/accounting/books';

import type { LedgerBooks } from '../finance/LedgerViews';
import type { ReportsPlanning } from '../finance/ReportsViews';
import { type ApiLedgerPage, ledgerBooks } from '../ledger/ledger-data';

export interface ApiGeneratedReport {
  id: string;
  kind: ReportKind;
  period: string;
  format: string;
  by: string;
  at: string;
  entries: number;
  checksum: string;
  headline: number;
}

export interface ApiReportsPage {
  ledger: ApiLedgerPage;
  prior_year: Record<string, number>;
  cash_flow_ytd: {
    operating: number;
    investing: number;
    financing: number;
  };
  periods: string[];
  generated: ApiGeneratedReport[];
  checksum: string;
  entries_count: number;
}

const STATEMENTS_LIST: ReportsPlanning['statementsList'] = [
  { kind: 'Profit & Loss', label: 'Profit and Loss (P&L)', note: 'Revenue, expenses and net profit', icon: 'chart' },
  { kind: 'Balance Sheet', label: 'Balance Sheet', note: 'Assets, liabilities and equity', icon: 'building' },
  { kind: 'Cash Flow', label: 'Cash Flow Statement', note: 'Operating, investing and financing cash flows', icon: 'sync' },
  { kind: 'Changes in Equity', label: 'Changes in Equity', note: 'Share capital, reserves and retained earnings', icon: 'shield' },
  { kind: 'General Ledger', label: 'General Ledger', note: 'All posted transactions by account', icon: 'doc' },
];

const MANAGEMENT_REPORTS: ReportsPlanning['managementReports'] = [
  { label: 'Revenue by Product & Channel', route: '/command/finance/profitability', icon: 'chart' },
  { label: 'Expenses by Category & Cost Centre', route: '/command/finance/expenses', icon: 'wallet' },
  { label: 'Teacher Payouts Summary', route: '/command/finance/teacher-payables', icon: 'people' },
  { label: 'Subscription & Churn Report', route: '/command/finance/subscriptions', icon: 'sync' },
  { label: 'Institution Performance (Schools)', route: '/command/finance/receivables', icon: 'building' },
  { label: 'Liquidity & Cash Runway', route: '/command/finance/forecast', icon: 'clock' },
  { label: 'KPI Financial Dashboard', route: '/command/overview', icon: 'grid' },
];

export function reportsBooks(data: ApiReportsPage): {
  ledger: LedgerBooks;
  planning: ReportsPlanning;
  generated: readonly GeneratedReport[];
} {
  const ledger = ledgerBooks(data.ledger);
  const planning: ReportsPlanning = {
    periods: data.periods.length ? data.periods : ['Jan 1 – Oct 31, 2026 (YTD)'],
    priorYear: data.prior_year,
    cashFlowYtd: data.cash_flow_ytd,
    statementsList: STATEMENTS_LIST,
    managementReports: MANAGEMENT_REPORTS,
    reportTrend: ledger.incomeTrend,
  };
  const generated: GeneratedReport[] = data.generated.map((r) => ({
    id: r.id,
    kind: r.kind,
    period: r.period,
    by: r.by,
    at: r.at,
    entries: r.entries,
    checksum: r.checksum,
    headline: r.headline,
  }));
  return { ledger, planning, generated };
}

function csvCell(v: string | number): string {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function reportsPackCsv(ledger: LedgerBooks, planning: ReportsPlanning, period: string): string {
  const head = 'Statement,Account Code,Item,Current (UGX),Prior Year (UGX),Period';
  const rows: string[] = [head];
  for (const a of ledger.accounts) {
    const stmt = a.type === 'Income' || a.type === 'Expense' ? 'Profit & Loss' : 'Balance Sheet';
    const cur = accountBalance(a.code, ledger.entries, ledger.accounts);
    const prior = planning.priorYear[a.code] ?? 0;
    rows.push([stmt, a.code, a.name, cur, prior, period].map(csvCell).join(','));
  }
  rows.push(['Cash Flow', '', 'Operating Cash Flow', planning.cashFlowYtd.operating, 0, period].map(csvCell).join(','));
  rows.push(['Cash Flow', '', 'Investing Cash Flow', planning.cashFlowYtd.investing, 0, period].map(csvCell).join(','));
  rows.push(['Cash Flow', '', 'Financing Cash Flow', planning.cashFlowYtd.financing, 0, period].map(csvCell).join(','));
  return rows.join('\n');
}
