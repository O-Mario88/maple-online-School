/**
 * Maple's own invoices (GET /api/v1/command/invoices/) as the design's Invoices page shows them: the figures the API
 * counted from issued invoices, each invoice with its items, payments, credit notes and history, and the tab counts.
 * Amounts are whole shillings. Nothing bills on a schedule, so there is no Recurring tab.
 */
import type { Kpi } from '@/features/command/kit/CmdParts';
import { short, ugx } from '@/features/command/finance/FinParts';
import type { Tone } from '@/features/portal/tokens';
import type { components } from '@/lib/api/schema';
import { dayLabel } from '@/lib/day-label';

export type InvoicesApi = components['schemas']['MapleInvoices'];
type ApiInvoice = components['schemas']['MapleInvoice'];
export type InvoiceKind = ApiInvoice['kind'];
export type InvoiceStatus = ApiInvoice['status'];
export type TabKey = 'all' | InvoiceKind | 'Draft' | 'Overdue';

export interface InvoiceRow {
  n: number;
  number: string;
  kind: InvoiceKind;
  customer: string;
  /** The town, or "(Individual)" for an independent learner. */
  where: string;
  description: string;
  issued: string;
  due: string;
  total: number;
  balance: number;
  status: InvoiceStatus;
  tone: Tone;
  draft: boolean;
  /** Who the invoice goes to: a learner under 18 is billed to their parent or guardian. */
  billedTo: string;
  notes: string;
  taxPct: number;
  lines: ApiInvoice['lines'];
  totals: ApiInvoice['totals'];
  /** Receipts and credit notes, in words. */
  payments: string[];
  /** Who did what, newest first: "Dec 9, 2026 • Mary N.: Invoice created". */
  history: string[];
}

export interface InvoicesView {
  asOf: string;
  kpis: Kpi[];
  rows: InvoiceRow[];
  counts: Readonly<Record<TabKey, number>>;
}

export const STATUS_TONE: Readonly<Record<InvoiceStatus, Tone>> = { Paid: 'green', Pending: 'orange', 'Partially Paid': 'blue', Overdue: 'red', Draft: 'grey' };
const ADULT = 18;

export function inTab(r: InvoiceRow, key: TabKey): boolean {
  if (key === 'all') return true;
  if (key === 'Institution' || key === 'Student') return r.kind === key;
  return r.status === key;
}

function billedTo(i: ApiInvoice): string {
  if (i.kind === 'Student' && i.guardian && (i.learner_age ?? ADULT) < ADULT) return `${i.guardian} (parent or guardian)`;
  return i.contact || i.customer;
}

function rowOf(i: ApiInvoice, n: number): InvoiceRow {
  return {
    n,
    number: i.number,
    kind: i.kind,
    customer: i.customer,
    where: i.kind === 'Student' ? '(Individual)' : i.place,
    description: i.description,
    issued: dayLabel(i.issued_on),
    due: dayLabel(i.due_on),
    total: i.totals.total_ugx,
    balance: i.totals.balance_ugx,
    status: i.status,
    tone: STATUS_TONE[i.status],
    draft: i.draft,
    billedTo: billedTo(i),
    notes: i.notes,
    taxPct: i.tax_pct,
    lines: i.lines,
    totals: i.totals,
    payments: [
      ...i.payments.map((p) => `${p.receipt} • ${ugx(p.amount_ugx)} • ${p.method} • ${dayLabel(p.paid_on)}`),
      ...i.credits.map((c) => `${c.number} • −${ugx(c.amount_ugx)} • ${c.reason}`),
    ],
    history: i.events.map((e) => `${dayLabel(e.at.slice(0, 10))} • ${e.by}: ${e.action}`),
  };
}

export function invoicesFromApi(api: InvoicesApi): InvoicesView {
  const f = api.figures;
  const kpis: Kpi[] = [
    { label: 'Total Invoiced', value: short(f.invoiced_ugx), caption: 'issued invoices', icon: 'receipt', tone: 'blue' },
    { label: 'Paid', value: short(f.paid_ugx), caption: 'received', icon: 'check', tone: 'green' },
    { label: 'Pending', value: short(f.pending_ugx), caption: 'not yet due', icon: 'clock', tone: 'orange' },
    { label: 'Overdue', value: short(f.overdue_ugx), caption: 'past the due date', icon: 'alert', tone: 'red' },
    { label: 'Institutions', value: String(f.institutions), caption: 'with an invoice', icon: 'people', tone: 'purple' },
    { label: 'Independent Students', value: String(f.learners), caption: 'with an invoice', icon: 'cap', tone: 'blue' },
  ];
  const rows = api.invoices.map((i, k) => rowOf(i, k + 1));
  const count = (key: TabKey) => rows.filter((r) => inTab(r, key)).length;
  return { asOf: api.as_of, kpis, rows, counts: { all: rows.length, Institution: count('Institution'), Student: count('Student'), Draft: count('Draft'), Overdue: count('Overdue') } };
}
