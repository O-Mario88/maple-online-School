/**
 * Maple's own bills (GET /api/v1/command/expenses/) as the design's Corporate Expenses page shows them: the year's
 * figures and what is still owed, counted by the API, each bill with its approval trail, spending by category and by
 * month. Amounts are whole shillings. Nothing stores a budget or recurring bills, so neither is drawn.
 */
import type { Kpi } from '@/features/command/kit/CmdParts';
import type { Part } from '@/features/command/finance/FinParts';
import { ugx } from '@/features/command/finance/FinParts';
import { TONES, type Tone } from '@/features/portal/tokens';
import type { components } from '@/lib/api/schema';

export type ExpensesApi = components['schemas']['MapleExpenses'];
type Bill = components['schemas']['MapleExpense'];
export type Category = Bill['category'];
export type BillStatus = 'Pending' | 'Approved' | 'Paid' | 'Rejected';

export interface ExpenseRow {
  key: string;
  ref: string;
  /** When it was recorded, "Dec 7, 2026". */
  date: string;
  due: string;
  description: string;
  category: Category;
  vendor: string;
  costCentre: string;
  amount: number;
  receipt: boolean;
  status: BillStatus;
  tone: Tone;
  /** Still to pay: waiting for approval or approved. */
  open: boolean;
  /** "1 of 2 approvals". */
  approvals: string;
  /** Who did what, oldest first: "Dec 7, 2026 – Approved by Denis Okello". */
  history: string[];
}

export interface ExpensesView {
  kpis: Kpi[];
  ap: { total: number; overdue: number; dueWeek: number; dueMonth: number };
  /** The categories with spending this year. */
  categories: Part[];
  /** The last 12 months: short month names and millions of shillings. */
  trend: { labels: string[]; values: number[] };
  rows: ExpenseRow[];
  /** The cost centres the bills already use, for recording a new one. */
  costCentres: string[];
}

export const CATEGORIES: readonly Category[] = ['Cloud & Infra', 'Software & AI', 'Salaries & Benefits', 'Marketing & Growth', 'Contractors & Services', 'Admin & Operations'];

const CATEGORY_TONE: Readonly<Record<Category, Tone>> = {
  'Cloud & Infra': 'blue',
  'Software & AI': 'purple',
  'Salaries & Benefits': 'green',
  'Marketing & Growth': 'orange',
  'Contractors & Services': 'red',
  'Admin & Operations': 'grey',
};

const STATUS: Readonly<Record<Bill['status'], { label: BillStatus; tone: Tone }>> = {
  pending: { label: 'Pending', tone: 'orange' },
  approved: { label: 'Approved', tone: 'blue' },
  paid: { label: 'Paid', tone: 'green' },
  rejected: { label: 'Rejected', tone: 'red' },
};

const ACTION: Readonly<Record<Bill['steps'][number]['action'], string>> = { recorded: 'Recorded', approved: 'Approved', paid: 'Paid', rejected: 'Rejected' };

const EAT_MS = 3 * 60 * 60 * 1000;
const MILLION = 1_000_000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const longDate = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
/** A YYYY-MM-DD day as "Dec 7, 2026". */
export const dayLabel = (iso: string) => longDate(new Date(`${iso}T00:00:00Z`));
/** A moment as its day in East Africa Time. */
const eatDay = (iso: string) => longDate(new Date(Date.parse(iso) + EAT_MS));

export const categoryTone = (c: Category): Tone => CATEGORY_TONE[c];

function rowOf(b: Bill): ExpenseRow {
  const s = STATUS[b.status];
  return {
    key: b.ref,
    ref: b.ref,
    date: dayLabel(b.recorded_on),
    due: dayLabel(b.due_on),
    description: b.description,
    category: b.category,
    vendor: b.vendor,
    costCentre: b.cost_centre,
    amount: b.amount_ugx,
    receipt: b.receipt,
    status: s.label,
    tone: s.tone,
    open: b.status === 'pending' || b.status === 'approved',
    approvals: `${b.approvals} of ${b.approvals_needed} approval${b.approvals_needed === 1 ? '' : 's'}`,
    history: b.steps.map((st) => `${eatDay(st.at)} – ${ACTION[st.action]} by ${st.by}${st.note ? `: ${st.note}` : ''}`),
  };
}

export function expensesFromApi(api: ExpensesApi): ExpensesView {
  const rows = api.expenses.map(rowOf);
  const { payable: p, year: y } = api;
  const waiting = rows.filter((r) => r.status === 'Pending').length;
  const share = (n: number) => (y.spent ? `${((n / y.spent) * 100).toFixed(1)}% of spending` : undefined);
  return {
    kpis: [
      { label: 'Spent This Year', value: ugx(y.spent), icon: 'layers', tone: 'blue', caption: `${y.count.toLocaleString('en-US')} bills` },
      { label: 'Paid This Year', value: ugx(y.paid), icon: 'doc', tone: 'green', caption: share(y.paid) },
      { label: 'Outstanding Payables', value: ugx(p.total), icon: 'clock', tone: 'orange', valueTone: 'orange' },
      { label: 'Overdue', value: ugx(p.overdue), icon: 'alert', tone: 'red' },
      { label: 'Waiting for Approval', value: waiting.toLocaleString('en-US'), icon: 'clipboard', tone: 'purple' },
    ],
    ap: { total: p.total, overdue: p.overdue, dueWeek: p.due_week, dueMonth: p.due_month },
    categories: api.by_category
      .filter((c) => c.amount_ugx > 0)
      .map((c) => {
        const cat = c.label as Category;
        return { label: c.label, value: c.amount_ugx, color: TONES[CATEGORY_TONE[cat] ?? 'grey'].solid, display: `UGX ${(c.amount_ugx / MILLION).toFixed(1)}M` };
      }),
    trend: {
      labels: api.by_month.map((m) => MONTHS[Number(m.label.slice(5, 7)) - 1] ?? m.label),
      values: api.by_month.map((m) => Math.round((m.amount_ugx / MILLION) * 10) / 10),
    },
    rows,
    costCentres: [...new Set(rows.map((r) => r.costCentre))].sort((a, b) => a.localeCompare(b)),
  };
}
