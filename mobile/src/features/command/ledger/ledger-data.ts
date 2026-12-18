/**
 * Maps GET /api/v1/command/accounting/ onto the approved LedgerViews shape and builds CSV exports.
 */
import type { BankItem, LastYearFigures, Period } from '@/features/command/logic/ledger';
import { type Account, entryTotals } from '@/features/school/accounting/books';
import type { LedgerEntry } from '@/mock/command-center/pf-ledger';

import type { LedgerBooks } from '../finance/LedgerViews';

export interface ApiLedgerPage {
  today: string;
  ledger: string;
  financial_year: string;
  journal_count: number;
  preparer: string;
  approvers: string[];
  accounts: {
    code: string;
    name: string;
    type: Account['type'];
    sub: string;
    status: Account['status'];
  }[];
  entries: {
    id: string;
    date: string;
    description: string;
    source: LedgerEntry['source'];
    route?: string;
    status: LedgerEntry['status'];
    created_by: string;
    posted_by?: string;
    posted_at?: string;
    reversed_by?: string;
    reverses?: string;
    lines: { account: string; debit: number; credit: number }[];
  }[];
  periods: {
    name: string;
    start: string;
    end: string;
    status: Period['status'];
    requested_by?: string;
    closed_by?: string;
  }[];
  bank: {
    account: string;
    code: string;
    statement: number;
    income: string;
    charges: string;
  };
  bank_items: BankItem[];
  income_trend: {
    labels: string[];
    revenue: number[];
    expenses: number[];
  };
  /** Last year's statement figures on the same day. */
  last_year: LastYearFigures;
}

const GROUPS: LedgerBooks['groups'] = [
  { code: '1000', name: 'Assets', type: 'Asset', tone: 'green' },
  { code: '2000', name: 'Liabilities', type: 'Liability', tone: 'red' },
  { code: '3000', name: 'Equity', type: 'Equity', tone: 'blue' },
  { code: '4000', name: 'Revenue', type: 'Revenue', tone: 'purple' },
  { code: '5000', name: 'Cost of Sales', type: 'Expense', tone: 'orange' },
  { code: '6000', name: 'Operating Expenses', type: 'Expense', tone: 'orange' },
];

export function ledgerBooks(data: ApiLedgerPage): LedgerBooks {
  const entries: LedgerEntry[] = data.entries.map((e) => ({
    id: e.id,
    date: e.date,
    description: e.description,
    source: e.source,
    ...(e.route ? { route: e.route } : {}),
    status: e.status,
    createdBy: e.created_by,
    ...(e.posted_by ? { postedBy: e.posted_by } : {}),
    ...(e.posted_at ? { postedAt: e.posted_at } : {}),
    ...(e.reversed_by ? { reversedBy: e.reversed_by } : {}),
    ...(e.reverses ? { reverses: e.reverses } : {}),
    lines: e.lines,
  }));

  const periods: Period[] = data.periods.map((p) => ({
    name: p.name,
    start: p.start,
    end: p.end,
    status: p.status,
    ...(p.requested_by ? { requestedBy: p.requested_by } : {}),
    ...(p.closed_by ? { closedBy: p.closed_by } : {}),
  }));

  return {
    TODAY: data.today,
    LEDGER: data.ledger,
    financialYear: data.financial_year,
    journalCount: data.journal_count,
    accounts: data.accounts,
    groups: GROUPS,
    entries,
    periods,
    bank: data.bank,
    bankItems: data.bank_items,
    incomeTrend: data.income_trend,
    lastYear: data.last_year,
  };
}

function csvCell(v: string | number): string {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function ledgerCsv(rows: readonly LedgerEntry[]): string {
  const head = 'Journal No,Date,Description,Source,Status,Debit (UGX),Credit (UGX),Created By,Posted By';
  const lines = rows.map((e) => {
    const totals = entryTotals(e);
    return [e.id, e.date, e.description, e.source, e.reversedBy ? 'Reversed' : e.status, totals.debit, totals.credit, e.createdBy, e.postedBy ?? ''].map(csvCell).join(',');
  });
  return [head, ...lines].join('\n');
}
