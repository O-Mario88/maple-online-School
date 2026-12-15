/**
 * Maps GET /api/v1/command/receivables/ onto the approved ReceivablesViews shape and formats CSV exports.
 */
import type { Kpi } from '@/features/command/kit/CmdParts';
import { agingBucket, balance, type Commitment } from '@/features/command/logic/receivables';
import type { ReceivableRow } from '@/mock/command-center/pf-revenue';

import type { ReceivablesBooks } from '../finance/ReceivablesViews';
import { ugx } from '../finance/FinKit';

export interface ApiReceivableRow {
  id: string;
  institution: string;
  plan: ReceivableRow['plan'];
  contract_value: number;
  invoiced: number;
  paid: number;
  oldest_due: string;
}

export interface ApiCommitment {
  id: string;
  receivable: string;
  amount: number;
  due: string;
  kept?: boolean;
  broken_before?: boolean;
}

export interface ApiReceivablesPage {
  today: string;
  receivables: ApiReceivableRow[];
  commitments: ApiCommitment[];
  totals: {
    total: number;
    current: number;
    days_31_60: number;
    days_61_90: number;
    over_90: number;
    contracts: number;
    active_value_ugx: number;
  };
  trend: {
    labels: string[];
    balance: number[];
    collections: number[];
  };
  activity: { text: string; when: string }[];
}

function pctLabel(part: number, total: number): string {
  return `${(total > 0 ? (part / total) * 100 : 0).toFixed(1)}%`;
}

export function receivablesBooks(data: ApiReceivablesPage): ReceivablesBooks {
  const receivables: ReceivableRow[] = data.receivables.map((r) => ({
    id: r.id,
    institution: r.institution,
    plan: r.plan,
    contractValue: r.contract_value,
    invoiced: r.invoiced,
    paid: r.paid,
    oldestDue: r.oldest_due,
  }));

  const commitments: Commitment[] = data.commitments.map((c) => ({
    id: c.id,
    receivable: c.receivable,
    amount: c.amount,
    due: c.due,
    kept: c.kept,
    brokenBefore: c.broken_before,
  }));

  const t = data.totals;
  const activeValueB = (t.active_value_ugx / 1e9).toFixed(2);
  const arStats: readonly Kpi[] = [
    { label: 'Total Receivables', value: ugx(t.total), icon: 'database', tone: 'blue' },
    { label: 'Current (0–30 Days)', value: ugx(t.current), caption: pctLabel(t.current, t.total), icon: 'check', tone: 'green', valueTone: 'green' },
    { label: '31 – 60 Days', value: ugx(t.days_31_60), caption: pctLabel(t.days_31_60, t.total), icon: 'calendar', tone: 'orange', valueTone: 'orange' },
    { label: '61 – 90 Days', value: ugx(t.days_61_90), caption: pctLabel(t.days_61_90, t.total), icon: 'calendar', tone: 'orange', valueTone: 'orange' },
    { label: 'Over 90 Days', value: ugx(t.over_90), caption: pctLabel(t.over_90, t.total), icon: 'calendar', tone: 'red', valueTone: 'red' },
    { label: 'Active Contracts', value: String(t.contracts), caption: `Value UGX ${activeValueB}B`, icon: 'doc', tone: 'grey' },
  ];

  return {
    TODAY: data.today,
    receivables,
    commitments,
    arStats,
    arTotals: {
      total: t.total,
      Current: t.current,
      '31 – 60 Days': t.days_31_60,
      '61 – 90 Days': t.days_61_90,
      '> 90 Days': t.over_90,
      contracts: t.contracts,
    },
    arTrend: {
      labels: data.trend.labels,
      balance: data.trend.balance,
      collections: data.trend.collections,
    },
    arActivity: data.activity,
  };
}

function csvCell(v: string | number): string {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function receivablesCsv(rows: readonly ReceivableRow[], today: string): string {
  const head = 'Contract,Institution,Plan,Contract Value (UGX),Invoiced (UGX),Paid (UGX),Balance (UGX),Aging';
  const lines = rows.map((r) =>
    [r.id, r.institution, r.plan, r.contractValue, r.invoiced, r.paid, balance(r), agingBucket(r, today)].map(csvCell).join(','),
  );
  return [head, ...lines].join('\n');
}
