/**
 * Maple's own invoices (GET /api/v1/command/invoices/) in the shape the design's Invoices page draws
 * (features/command/views/InvoicesViews): its invoice rows, each in its own currency's units; the KPI tiles with their
 * change since last month; the tab totals; the date ranges; and the Create Invoice dialog's customers, price list and
 * exchange rates. The API counts the figures; this only words them as the design does.
 */
import type { InvoicesBilling } from '@/features/command/views/InvoicesViews';
import { type Currency, invoiceStatus, invoiceTotals } from '@/features/command/logic/invoices';
import type { components } from '@/lib/api/schema';
import { dayLabel } from '@/lib/day-label';
import type { KpiData } from '@/mock/command-center/shared';
import type { InvoiceRow } from '@/mock/command-center/billing';

export type InvoicesApi = components['schemas']['MapleInvoices'];
type ApiInvoice = components['schemas']['MapleInvoice'];
type Month = InvoicesApi['months'][number];

/** Minor units in one unit of each currency: shillings for UGX, cents for KES and USD. */
const MINOR: Readonly<Record<string, number>> = { UGX: 1, KES: 100, USD: 100 };
const KAMPALA_MS = 3 * 3_600_000;
const ADULT = 18;

const units = (minor: number, currency: string) => minor / (MINOR[currency] ?? 1);

/** An amount typed in a currency's units, in its minor units for the API. */
export const toMinor = (amount: number, currency: string) => Math.round(amount * (MINOR[currency] ?? 1));

/** The Kampala day of an instant, as the design writes dates: "Dec 9, 2026". */
function kampalaDay(at: string): string {
  return dayLabel(new Date(Date.parse(at) + KAMPALA_MS).toISOString().slice(0, 10));
}

/** One of Maple's invoices as the design's row; n counts from 0. */
export function invoiceRow(i: ApiInvoice, n = 0): InvoiceRow {
  const c = i.currency;
  return {
    id: i.number,
    n: n + 1,
    number: i.number,
    type: i.kind,
    customer: i.customer,
    place: i.place,
    description: i.description,
    currency: c as Currency,
    issueDate: i.issued_on,
    dueDate: i.due_on,
    lines: i.lines.map((l) => ({ description: l.description, qty: l.qty, unitPrice: units(l.unit_price_minor, c) })),
    discount: units(i.discount_minor, c),
    taxRate: i.tax_pct / 100,
    payments: i.payments.map((p) => ({ id: p.receipt, receipt: p.receipt, amount: units(p.amount_minor, c), method: p.method, date: dayLabel(p.paid_on) })),
    credits: i.credits.map((x) => ({ id: x.number, number: x.number, amount: units(x.amount_minor, c), reason: x.reason, date: dayLabel(x.issued_on) })),
    audit: i.events.map((e) => ({ at: kampalaDay(e.at), by: e.by, action: e.action })),
    draft: i.draft,
    learnerAge: i.learner_age ?? undefined,
    guardian: i.guardian ? { name: i.guardian, verified: true } : undefined,
    terms: i.terms,
    contact: i.contact,
    notes: i.notes,
    recurring: i.recurring,
  };
}

/** "UGX 2.48B", "UGX 412.6M": amounts as the design's tiles write them. */
export function compactUgx(n: number): string {
  if (n >= 1e9) return `UGX ${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `UGX ${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `UGX ${(n / 1e3).toFixed(1)}K`;
  return `UGX ${n.toLocaleString('en-US')}`;
}

/** The change since last month, "28%" (down when it fell); none when last month had nothing to measure against. */
function change(now: number, before: number): Pick<KpiData, 'delta' | 'down'> {
  if (!before) return {};
  const pct = Math.round(((now - before) / before) * 100);
  return { delta: `${Math.abs(pct)}%`, down: pct < 0 };
}

const TILES: readonly { label: string; measure: keyof Omit<Month, 'month'>; icon: KpiData['icon']; tone: KpiData['tone']; money: boolean }[] = [
  { label: 'Total Invoiced', measure: 'invoiced_ugx', icon: 'receipt', tone: 'blue', money: true },
  { label: 'Paid', measure: 'paid_ugx', icon: 'check', tone: 'green', money: true },
  { label: 'Pending', measure: 'pending_ugx', icon: 'clock', tone: 'orange', money: true },
  { label: 'Overdue', measure: 'overdue_ugx', icon: 'alert', tone: 'red', money: true },
  { label: 'Institutions', measure: 'institutions', icon: 'people', tone: 'purple', money: false },
  { label: 'Independent Students', measure: 'learners', icon: 'cap', tone: 'blue', money: false },
];

function tiles(months: readonly Month[]): readonly KpiData[] {
  const [now, before] = months;
  return TILES.map((t) => {
    const value = now?.[t.measure] ?? 0;
    return {
      label: t.label,
      value: t.money ? compactUgx(value) : value.toLocaleString('en-US'),
      ...change(value, before?.[t.measure] ?? 0),
      caption: t.money ? 'vs. last month' : 'active this month',
      icon: t.icon,
      tone: t.tone,
    };
  });
}

const monthStart = (y: number, m: number) => new Date(Date.UTC(y, m, 1));
const iso = (d: Date) => d.toISOString().slice(0, 10);
const span = (from: Date, to: Date) => `${dayLabel(iso(from))} – ${dayLabel(iso(to))}`;

/** This month, last month, and the three months before this one, as the design's date ranges. */
/** The design's date ranges for the month `today` falls in: this month, last month and the last quarter. */
export function monthRanges(today: string): readonly string[] {
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7)) - 1;
  const end = (k: number) => new Date(monthStart(y, m + k + 1).getTime() - 86_400_000);
  return [span(monthStart(y, m), end(0)), span(monthStart(y, m - 1), end(-1)), span(monthStart(y, m - 3), end(-1))];
}

export function invoicesBilling(api: InvoicesApi): InvoicesBilling & { ranges: readonly string[] } {
  const invoices = api.invoices.map((i, n) => invoiceRow(i, n));
  const t = api.tabs;
  return {
    TODAY: api.as_of,
    invoices,
    featuredInvoice: (api.invoices.find((i) => !i.draft && i.totals.balance_minor > 0) ?? api.invoices[0])?.number ?? null,
    invoiceStats: tiles(api.months),
    invoiceTotals: { all: t.all, Institution: t.institution, Student: t.student, Draft: t.draft, Overdue: t.overdue, Recurring: t.recurring },
    catalogue: api.price_list.map((p) => ({ item: p.item, price: p.price_ugx, for: p.kind })),
    institutionCustomers: api.customers.filter((c) => c.kind === 'Institution').map((c) => c.name),
    learnerCustomers: api.customers.filter((c) => c.kind === 'Student').map((c) => ({ name: c.name, age: c.learner_age ?? ADULT, guardian: c.guardian || undefined })),
    fxRates: Object.fromEntries([['UGX', 1], ...api.fx.map((f) => [f.currency, f.per_ugx] as const)]),
    ranges: monthRanges(api.as_of),
  };
}

const CSV_HEAD = ['Invoice No.', 'Type', 'Customer', 'Place', 'Description', 'Issue Date', 'Due Date', 'Currency', 'Total', 'Balance', 'Status'];

const cell = (v: string | number) => {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** The invoices shown, as a CSV: amounts in each invoice's currency, its status as of today. */
export function invoicesCsv(rows: readonly InvoiceRow[], today: string): string {
  const lines = rows.map((i) => {
    const t = invoiceTotals(i);
    return [i.number, i.type, i.customer, i.place, i.description, i.issueDate, i.dueDate, i.currency, t.total, t.balance, invoiceStatus(i, today)].map(cell).join(',');
  });
  return [CSV_HEAD.join(','), ...lines].join('\n');
}
