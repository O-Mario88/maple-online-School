/**
 * Maple's bills (GET /api/v1/command/expenses/) in the shape the design's Corporate Expenses page draws: each bill
 * with its approval trail in the design's words, the year's figures, what is still owed and the budget as the API
 * counts them (its bills plus what it brought forward), the six tiles, spending by category under the design's names,
 * the last ten months against their budget, the recurring bills and the cost centres. Amounts are whole shillings.
 */
import { Maple } from '@/constants/maple';
import { Palette } from '@/constants/palette';
import type { ExpensesBooks } from '@/features/command/finance/ExpensesViews';
import { ugx } from '@/features/command/finance/FinParts';
import type { Expense, ExpenseStatus } from '@/features/command/logic/expenses';
import type { components } from '@/lib/api/schema';

export type ExpensesApi = components['schemas']['MapleExpenses'];
type Bill = components['schemas']['MapleExpense'];

const STATUS: Readonly<Record<Bill['status'], ExpenseStatus>> = { pending: 'Pending', approved: 'Approved', paid: 'Paid', rejected: 'Rejected' };

/** The design's names and colours for the API's categories, in the sample's words. */
const CATEGORY: Readonly<Record<string, { label: string; color: string }>> = {
  'Cloud & Infra': { label: 'Cloud & Infrastructure', color: Maple.blue },
  'Salaries & Benefits': { label: 'Salaries & Benefits', color: Maple.successText },
  'Software & AI': { label: 'Software & AI Tools', color: Maple.warning },
  'Marketing & Growth': { label: 'Marketing & Growth', color: Maple.blue },
  'Contractors & Services': { label: 'Contractors & Services', color: Maple.warning },
  'Admin & Operations': { label: 'Admin & Operations', color: Palette.teal700 },
  Other: { label: 'Other', color: Maple.muted },
};

const TREND_MONTHS = 10;
const MILLION = 1_000_000;
const EAT_MS = 3 * 60 * 60 * 1000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A moment as its day in Kampala, YYYY-MM-DD. */
const kampalaDay = (iso: string) => new Date(Date.parse(iso) + EAT_MS).toISOString().slice(0, 10);
const millions = (n: number) => Math.round((n / MILLION) * 10) / 10;

function historyOf(b: Bill): Expense['history'] {
  let approvals = 0;
  return b.steps.map((s) => {
    if (s.action === 'approved') approvals += 1;
    const action =
      s.action === 'recorded' ? 'Recorded'
      : s.action === 'paid' ? 'Paid'
      : s.action === 'rejected' ? (s.note ? `Rejected: ${s.note}` : 'Rejected')
      : b.approvals_needed > 1 ? `Approved (${approvals} of ${b.approvals_needed})`
      : 'Approved';
    return { by: s.by, action, at: kampalaDay(s.at) };
  });
}

/** One bill as the design draws it. */
export function billOf(b: Bill): Expense {
  return {
    id: b.ref,
    date: b.recorded_on,
    description: b.description,
    category: b.category,
    vendor: b.vendor,
    costCentre: b.cost_centre,
    amount: b.amount_ugx,
    due: b.due_on,
    receipt: b.receipt,
    status: STATUS[b.status],
    history: historyOf(b),
  };
}

/** The change on last year's spending by the same day, "12.8%", or nothing when there is none to compare. */
function change(spent: number, lastYear: number): { delta?: string; down?: boolean } {
  if (lastYear <= 0) return {};
  const pct = (spent / lastYear - 1) * 100;
  return { delta: `${Math.abs(pct).toFixed(1)}%`, down: pct < 0 };
}

export function expensesBooks(api: ExpensesApi): ExpensesBooks {
  const { year, payable } = api;
  const months = api.by_month.slice(-TREND_MONTHS);
  const categories = api.by_category
    .filter((c) => c.amount_ugx > 0)
    .map((c) => ({ label: CATEGORY[c.label]?.label ?? c.label, value: c.amount_ugx, color: CATEGORY[c.label]?.color ?? Maple.muted, other: c.label === 'Other' }))
    .sort((a, b) => Number(a.other) - Number(b.other) || b.value - a.value)
    .map(({ label, value, color }) => ({ label, value, color }));
  return {
    TODAY: api.as_of,
    expenses: api.expenses.map(billOf),
    costCentres: api.cost_centres,
    approvers: [],
    expStats: [
      { label: 'Total Expenses (YTD)', value: ugx(year.spent), icon: 'layers', tone: 'blue', ...change(year.spent, year.spent_last_year) },
      { label: 'Paid Expenses', value: ugx(year.paid), icon: 'doc', tone: 'blue' },
      { label: 'Outstanding Payables', value: ugx(payable.total), icon: 'clock', tone: 'orange', valueTone: 'orange' },
      { label: 'Recurring (Monthly)', value: ugx(api.recurring.monthly_ugx), icon: 'calendar', tone: 'purple' },
      { label: 'Budget (YTD)', value: ugx(year.budget), icon: 'chart', tone: 'blue' },
      { label: 'Budget Utilization', value: '', icon: 'check', tone: 'green' },
    ],
    expTotals: {
      count: year.count,
      spent: year.spent,
      paid: year.paid,
      budget: year.budget,
      ap: { total: payable.total, overdue: payable.overdue, dueWeek: payable.due_week, dueMonth: payable.due_month },
    },
    expByCategory: categories,
    expTrend: {
      labels: months.map((m) => MONTHS[Number(m.label.slice(5, 7)) - 1] ?? m.label),
      actual: months.map((m) => millions(m.amount_ugx)),
      budget: months.map((m) => millions(m.budget_ugx)),
    },
    recurring: api.recurring.bills.map((r) => ({ name: r.name, amount: r.amount_ugx, badge: r.badge, color: r.colour })),
  };
}

const cell = (v: string | number) => {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** The expense register as CSV: the bills shown, each with its receipt and approval history. */
export function expensesCsv(rows: readonly Expense[]): string {
  const head = ['Date', 'Expense', 'Category', 'Vendor', 'Cost Center', 'Amount (UGX)', 'Due', 'Receipt', 'Status', 'Approval History'];
  const lines = rows.map((e) =>
    [e.date, e.description, e.category, e.vendor, e.costCentre, e.amount, e.due, e.receipt ? 'Yes' : 'No', e.status, e.history.map((h) => `${h.at} ${h.action} by ${h.by}`).join('; ')].map(cell).join(','),
  );
  return [head.join(','), ...lines].join('\n');
}
