/**
 * Maple Command › Finance › Tax & Compliance on the Go API: GET /api/v1/command/tax/ mapped onto the shape the
 * design draws (TaxDesk and TaxPhone), so the page looks as designed with Maple's own figures.
 */
import type { Filing } from '@/features/command/logic/tax';
import { rangeOf } from '@/features/command/revenue/revenue-data';
import type { TaxData } from '@/features/command/views/TaxViews';
import type { components } from '@/lib/api/schema';
import { dayLabel } from '@/lib/day-label';
import type { TaxRow } from '@/mock/command-center/billing';
import type { KpiData } from '@/mock/command-center/shared';

export type TaxPage = components['schemas']['MapleTaxPage'];
export type TaxObligation = components['schemas']['TaxObligation'];

export const VAT_DOC = 'vat-registration';
export const VAT_DOC_NAME = 'VAT Registration Certificate.pdf';
export const VERIFIED = 'COMPLETED_VERIFIED';
const TAX_TABS = ['Transactions', 'Tax Filings', 'eFRIS', 'Withholding Tax', 'Exemptions & Zero-Rated', 'Compliance Documents', 'Audit Trail'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const EAT_MS = 3 * 60 * 60 * 1000;

const shortMonth = (ym: string) => MONTHS[Number(ym.slice(5, 7)) - 1];
/** "Oct 2026" for 2026-10. */
export const monthLabel = (ym: string) => `${shortMonth(ym)} ${ym.slice(0, 4)}`;
const inMillions = (n: number) => Math.round(n / 1e5) / 10;
const ugxShort = (n: number) => (Math.abs(n) >= 1e6 ? `UGX ${(n / 1e6).toFixed(1)}M` : Math.abs(n) >= 1e3 ? `UGX ${(n / 1e3).toFixed(1)}K` : `UGX ${n}`);

/** An instant's day and time in East Africa Time: ["2026-10-26", "14:32"]. */
function eat(at: string): [string, string] {
  const t = new Date(Date.parse(at) + EAT_MS).toISOString();
  return [t.slice(0, 10), t.slice(11, 16)];
}

function change(now: number, before: number): Pick<KpiData, 'delta' | 'down'> {
  if (!before) return {};
  return { delta: `${Math.round((Math.abs(now - before) / before) * 100)}%`, down: now < before };
}

/** The name of a return on the filing calendar, as the API names its acknowledgement. */
export function obligationTitle(kind: string, period: string): string {
  const month = /^\d{4}-\d{2}$/.test(period) ? monthLabel(period) : period;
  switch (kind) {
    case 'VAT_MONTHLY':
      return `VAT Return (${month})`;
    case 'WHT_MONTHLY':
      return `Withholding Tax (${month})`;
    case 'CIT_PROVISIONAL_M6':
    case 'CIT_PROVISIONAL_M12':
      return `Provisional Income Tax (${period})`;
    case 'CIT_FINAL_ANNUAL':
      return `Annual Income Tax Return (${period})`;
  }
  return `${kind} (${period})`;
}

function stats(p: TaxPage): readonly KpiData[] {
  return [
    { label: 'Total Tax Collected', value: ugxShort(p.totals.total), ...change(p.totals.total, p.previous.total), caption: 'vs. last month', icon: 'database', tone: 'blue' },
    { label: 'VAT (18%)', value: ugxShort(p.totals.vat), ...change(p.totals.vat, p.previous.vat), caption: 'vs. last month', icon: 'chart', tone: 'green' },
    { label: 'Withholding Tax', value: ugxShort(p.totals.wht), ...change(p.totals.wht, p.previous.wht), caption: 'vs. last month', icon: 'person', tone: 'purple' },
    { label: 'Pending Filings', value: String(p.pending_filings), caption: 'require attention', icon: 'clock', tone: 'red' },
  ];
}

function rows(p: TaxPage): readonly TaxRow[] {
  return p.transactions.map((t, i) => ({
    n: i + 1,
    id: t.reference,
    date: t.date,
    taxable: t.taxable,
    tax: t.tax,
    taxType: t.tax_type,
    efris: t.status,
    efrisReceipt: t.efris_receipt ?? undefined,
    invoice: t.invoice || '—',
    customer: t.customer,
    kind: t.kind,
    type: t.type,
    method: t.method,
    notes: t.efris_error ? `${t.notes} • eFRIS: ${t.efris_error}` : t.notes,
  }));
}

function filings(p: TaxPage): readonly Filing[] {
  return p.obligations.map((o) => ({
    id: String(o.id),
    title: obligationTitle(o.obligation_type, o.period),
    due: o.effective_due,
    done: o.status === VERIFIED,
    filedOn: o.filed_at ? dayLabel(eat(o.filed_at)[0]) : undefined,
  }));
}

export interface TaxBooks {
  billing: TaxData['billing'];
  ranges: readonly string[];
  range: string;
  monthLabel: string;
  lastSync: string | null;
}

export function taxBooks(p: TaxPage): TaxBooks {
  return {
    billing: {
      TODAY: p.today,
      taxTxns: rows(p),
      filings: filings(p),
      taxAudit: p.audit.map((a) => {
        const [day, time] = eat(a.at);
        return `${dayLabel(day)} ${time} • ${a.by} ${a.line}`;
      }),
      taxTabs: TAX_TABS,
      taxStats: stats(p),
      taxTrend: {
        labels: p.trend.map((m) => shortMonth(m.month)),
        vat: p.trend.map((m) => inMillions(m.vat)),
        wht: p.trend.map((m) => inMillions(m.wht)),
        other: p.trend.map((m) => inMillions(m.dst + m.other)),
      },
      octoberTax: { VAT: p.totals.vat, WHT: p.totals.wht, DST: p.totals.dst, Other: p.totals.other },
      exemptions: p.exemptions,
    },
    ranges: p.months.map(rangeOf),
    range: rangeOf(p.month),
    monthLabel: monthLabel(p.month),
    lastSync: p.efris.last_sync ? dayLabel(eat(p.efris.last_sync)[0]) : null,
  };
}
