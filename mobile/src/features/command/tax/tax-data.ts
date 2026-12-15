/**
 * Maps Maple Command › Finance › Tax & Compliance API responses (`GET /api/v1/command/tax/`)
 * onto the shape expected by `TaxDesk` / `TaxPhone`, and builds CSV exports for tax reports and
 * compliance documents.
 */
import type { Kpi } from '@/features/command/kit/CmdParts';
import { type EfrisStatus, type Filing, taxFor, type TaxType, totalWithTax } from '@/features/command/logic/tax';
import type { TaxBilling, TaxRow } from '@/features/command/views/TaxViews';

export interface ApiTaxTxn {
  n: number;
  id: string;
  date: string;
  invoice: string;
  customer: string;
  kind: 'Institution' | 'Individual';
  type: string;
  taxable: number;
  tax_type: TaxType;
  method: string;
  notes: string;
  efris: EfrisStatus;
  efris_receipt?: string | null;
}

export interface ApiTaxFiling {
  id: string;
  title: string;
  due: string;
  done: boolean;
  filed_on?: string;
}

export interface ApiTaxPage {
  today: string;
  tax_txns: ApiTaxTxn[];
  filings: ApiTaxFiling[];
  tax_trend: { labels: string[]; vat: number[]; wht: number[]; other: number[] };
  october_tax: { vat: number; wht: number; dst: number; other: number };
  deltas: { total_pct: number; vat_pct: number; wht_pct: number; pending_pct: number };
  exemptions: { item: string; rule: string }[];
  tax_audit: string[];
  tax_tabs: string[];
  ranges: string[];
}

function shortMillions(ugxAmount: number): string {
  if (Math.abs(ugxAmount) >= 1_000_000_000) return `UGX ${(ugxAmount / 1_000_000_000).toFixed(2)}B`;
  if (Math.abs(ugxAmount) >= 1_000_000) return `UGX ${(ugxAmount / 1_000_000).toFixed(1)}M`;
  return `UGX ${Math.round(ugxAmount).toLocaleString('en-US')}`;
}

export function taxBooks(api: ApiTaxPage): { billing: TaxBilling; ranges: readonly string[] } {
  const oct = api.october_tax ?? { vat: 0, wht: 0, dst: 0, other: 0 };
  const totalTax = oct.vat + oct.wht + oct.dst + oct.other;
  const d = api.deltas ?? { total_pct: 28, vat_pct: 32, wht_pct: 12, pending_pct: 50 };

  const filings: readonly Filing[] = (api.filings ?? []).map((f) => ({
    id: f.id,
    title: f.title,
    due: f.due,
    done: f.done,
    filedOn: f.filed_on || undefined,
  }));

  const pendingFilings = filings.filter((f) => !f.done).length;
  const taxStats: readonly Kpi[] = [
    { label: 'Total Tax Collected', value: shortMillions(totalTax), delta: `${d.total_pct}%`, caption: 'vs. last month', icon: 'database', tone: 'blue' },
    { label: 'VAT (18%)', value: shortMillions(oct.vat), delta: `${d.vat_pct}%`, caption: 'vs. last month', icon: 'chart', tone: 'green' },
    { label: 'Withholding Tax', value: shortMillions(oct.wht), delta: `${d.wht_pct}%`, caption: 'vs. last month', icon: 'person', tone: 'purple' },
    { label: 'Pending Filings', value: String(pendingFilings), delta: `${d.pending_pct}%`, down: true, caption: 'require attention', icon: 'clock', tone: 'red' },
  ];

  const taxTxns: readonly TaxRow[] = (api.tax_txns ?? []).map((t) => ({
    n: t.n,
    id: t.id,
    date: t.date,
    invoice: t.invoice,
    customer: t.customer,
    kind: t.kind,
    type: t.type,
    taxable: t.taxable,
    taxType: t.tax_type,
    method: t.method,
    notes: t.notes,
    efris: t.efris,
    efrisReceipt: t.efris_receipt || undefined,
  }));

  const billing: TaxBilling = {
    TODAY: api.today || '2026-10-26',
    taxTxns,
    filings,
    taxStats,
    taxTrend: {
      labels: api.tax_trend?.labels ?? [],
      vat: api.tax_trend?.vat ?? [],
      wht: api.tax_trend?.wht ?? [],
      other: api.tax_trend?.other ?? [],
    },
    octoberTax: {
      VAT: oct.vat,
      WHT: oct.wht,
      DST: oct.dst,
      Other: oct.other,
    },
    exemptions: api.exemptions ?? [],
    taxAudit: api.tax_audit ?? [],
    taxTabs: api.tax_tabs?.length
      ? api.tax_tabs
      : ['Transactions', 'Tax Filings', 'eFRIS', 'Withholding Tax', 'Exemptions & Zero-Rated', 'Compliance Documents', 'Audit Trail'],
  };

  const ranges = api.ranges?.length
    ? api.ranges
    : ['Oct 1 – Oct 31, 2026', 'Sep 1 – Sep 30, 2026', 'Last 90 Days', 'Year to Date (2026)'];

  return { billing, ranges };
}

function csvCell(v: string | number): string {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function taxReportCsv(b: TaxBilling): string {
  const lines: string[] = [
    ['Section', 'Reference', 'Date', 'Invoice', 'Customer', 'Tax Type', 'Taxable (UGX)', 'Tax (UGX)', 'Total (UGX)', 'eFRIS Status', 'eFRIS Receipt']
      .map(csvCell)
      .join(','),
  ];
  for (const t of b.taxTxns) {
    lines.push(
      ['Transaction', t.id, t.date, t.invoice, t.customer, t.taxType, t.taxable, taxFor(t.taxable, t.taxType), totalWithTax(t), t.efris, t.efrisReceipt ?? '']
        .map(csvCell)
        .join(','),
    );
  }
  for (const f of b.filings) {
    lines.push(['Filing', f.id, f.due, '', f.title, '', '', '', '', f.done ? 'Filed' : 'Pending', f.filedOn ?? ''].map(csvCell).join(','));
  }
  return lines.join('\n');
}

export function taxDocumentCsv(docName: string, b: TaxBilling): string {
  const rows: string[] = [
    ['Document', 'Generated Date', 'Filings Completed', 'Pending Filings', 'VAT (UGX)', 'WHT (UGX)', 'DST (UGX)'].map(csvCell).join(','),
    [
      docName,
      b.TODAY,
      b.filings.filter((f) => f.done).length,
      b.filings.filter((f) => !f.done).length,
      b.octoberTax.VAT,
      b.octoberTax.WHT,
      b.octoberTax.DST,
    ]
      .map(csvCell)
      .join(','),
  ];
  return rows.join('\n');
}

export function taxTxnDocumentCsv(t: TaxRow, docName: string): string {
  return [
    ['Document', 'Reference', 'Invoice', 'Date', 'Customer', 'Tax Type', 'Taxable (UGX)', 'Tax (UGX)', 'Total (UGX)', 'eFRIS Status', 'eFRIS Receipt']
      .map(csvCell)
      .join(','),
    [docName, t.id, t.invoice, t.date, t.customer, t.taxType, t.taxable, taxFor(t.taxable, t.taxType), totalWithTax(t), t.efris, t.efrisReceipt ?? '']
      .map(csvCell)
      .join(','),
  ].join('\n');
}
