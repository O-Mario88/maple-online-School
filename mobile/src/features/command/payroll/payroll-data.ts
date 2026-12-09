/**
 * Maple's own payroll (GET /api/v1/command/payroll/) in the shape the design's Corporate Payroll page draws: the
 * staff with their pay and photos, the company's totals (what the page brings forward included), this cycle's runs,
 * the trend, the calendar and the months the page names. Amounts are whole shillings; the trend is in millions.
 */
import { Maple } from '@/constants/maple';
import type { PayMonths, PayRun, PayrollBooks, PayStaff } from '@/features/command/finance/PayrollViews';
import { ugx } from '@/features/command/finance/FinParts';
import type { Kpi } from '@/features/command/kit/CmdParts';
import type { components } from '@/lib/api/schema';

export type PayrollApi = components['schemas']['MaplePayroll'];
type ApiPerson = components['schemas']['MapleStaffPay'];
type ApiRun = components['schemas']['MaplePayrollRun'];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MILLION = 1_000_000;
const DAY_MS = 86_400_000;
const STATUS: Readonly<Record<ApiRun['status'], PayRun['status']>> = { draft: 'Draft', pending: 'Pending', approved: 'Approved', paid: 'Paid' };

const monthIndex = (period: string) => Number(period.slice(5, 7)) - 1;
/** A YYYY-MM month as "Dec 2026". */
export const periodLabel = (period: string): string => `${MONTHS[monthIndex(period)] ?? period} ${period.slice(0, 4)}`;

/** The month after a YYYY-MM month. */
function nextMonth(period: string): string {
  const year = Number(period.slice(0, 4));
  const month = monthIndex(period) + 1;
  return month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, '0')}`;
}

function previousMonth(period: string): string {
  const year = Number(period.slice(0, 4));
  const month = monthIndex(period);
  return month === 0 ? `${year - 1}-12` : `${year}-${String(month).padStart(2, '0')}`;
}

const dayOf = (iso: string) => new Date(`${iso}T00:00:00Z`);
const longDay = (iso: string) => dayOf(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const shortDay = (iso: string) => dayOf(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

function personOf(p: ApiPerson, base: string): PayStaff {
  return {
    id: p.ref,
    name: p.name,
    department: p.department,
    employment: p.employment === 'contract' ? 'Contract' : 'Permanent',
    country: 'UG',
    gross: p.gross_ugx,
    history: p.history.map((h) => ({ effective: h.effective_on, gross: h.gross_ugx, reason: h.reason })),
    photo: p.photo ? { uri: `${base}${p.photo}` } : undefined,
  };
}

function runOf(r: ApiRun): PayRun {
  const status = STATUS[r.status];
  const bonus = r.kind === 'bonus';
  return {
    period: bonus ? `${periodLabel(r.period)} Bonus` : periodLabel(r.period),
    label: bonus ? `Year-End Bonus (${MONTHS[monthIndex(r.period)]})` : `${periodLabel(r.period)} Payroll${status === 'Draft' ? ' (Draft)' : ''}`,
    amount: r.totals.cost,
    preparedBy: r.prepared_by,
    approvals: r.approvals,
    status,
    ref: bonus ? undefined : r.period,
  };
}

/** This cycle's runs, oldest first: the closed month's and later, each month's salary run before its bonus. */
function cycleRuns(api: PayrollApi, closed: string, draft: string): PayRun[] {
  const current = api.runs.filter((r) => r.period >= closed).sort((a, b) => a.period.localeCompare(b.period) || b.kind.localeCompare(a.kind));
  const runs = current.map(runOf);
  if (current.some((r) => r.kind === 'salary' && r.period === draft)) return runs;
  const offered: PayRun = { period: periodLabel(draft), label: `${periodLabel(draft)} Payroll (Draft)`, amount: api.totals.cost, preparedBy: '', approvals: [], status: 'Draft', ref: draft };
  const at = runs.findIndex((r) => r.ref === undefined && r.period.startsWith(periodLabel(draft)));
  return at < 0 ? [...runs, offered] : [...runs.slice(0, at), offered, ...runs.slice(at)];
}

function monthsOf(api: PayrollApi, closed: string, draft: string): PayMonths {
  const due = api.statutory.due_on || `${draft}-15`;
  return { closed: periodLabel(closed), closedName: MONTH_NAMES[monthIndex(closed)] ?? closed, draft: periodLabel(draft), due: shortDay(due), dueFull: longDay(due), effective: `${draft}-01` };
}

function statsOf(api: PayrollApi, closed: string): Kpi[] {
  const t = api.totals;
  const closedCost = api.by_month.at(-1)?.cost ?? t.cost;
  const change = api.last_year_cost > 0 ? ((closedCost - api.last_year_cost) / api.last_year_cost) * 100 : undefined;
  const delta = change === undefined ? {} : { delta: `${Math.abs(change).toFixed(1)}%`, down: change < 0 };
  return [
    { label: `Payroll Cost (${MONTHS[monthIndex(closed)]})`, value: ugx(t.cost), ...delta, icon: 'database', tone: 'purple' },
    { label: 'Employees', value: t.staff.toLocaleString('en-US'), caption: 'Active', icon: 'people', tone: 'blue' },
    { label: 'Gross Salaries', value: ugx(t.gross), icon: 'layers', tone: 'green' },
    { label: 'Total Deductions', value: ugx(t.deductions), icon: 'shield', tone: 'orange', valueTone: 'red' },
    { label: 'Benefits (Employer)', value: ugx(t.benefits), icon: 'heart', tone: 'purple' },
    { label: 'Statutory Obligations', value: ugx(api.statutory.total), icon: 'building', tone: 'red', valueTone: 'red' },
    { label: 'Net Pay', value: ugx(t.net), icon: 'check', tone: 'green' },
  ];
}

/** The API's payroll as the design's page data. `base` is the API's address, for the staff photos. */
export function payrollBooks(api: PayrollApi, base: string): PayrollBooks {
  const closed = api.closed_period || previousMonth(api.as_of.slice(0, 7));
  const draft = nextMonth(closed);
  const t = api.totals;
  const today = dayOf(api.as_of).getTime();
  return {
    staff: api.staff.map((p) => personOf(p, base)),
    runs: cycleRuns(api, closed, draft),
    previousGross: Object.fromEntries(api.staff.flatMap((p) => (p.previous_gross_ugx === null || p.previous_gross_ugx === undefined ? [] : [[p.ref, p.previous_gross_ugx]]))),
    payTotals: { employees: t.staff, gross: t.gross, paye: t.paye, nssfEmployee: t.nssf_employee, wht: t.wht, deductions: t.deductions, net: t.net, nssfEmployer: t.nssf_employer, benefits: t.benefits, cost: t.cost },
    payStats: statsOf(api, closed),
    payTrend: {
      labels: api.by_month.map((m) => MONTHS[monthIndex(m.period)] ?? m.period),
      net: api.by_month.map((m) => m.net / MILLION),
      total: api.by_month.map((m) => m.cost / MILLION),
    },
    calendar: api.calendar.map((c, i) => ({ label: c.label, run: longDay(c.run_on), inDays: Math.round((dayOf(c.run_on).getTime() - today) / DAY_MS), color: i === 0 ? Maple.successText : Maple.blue })),
    approvers: [],
    preparer: '',
    months: monthsOf(api, closed, draft),
    statutoryPaid: Boolean(api.statutory.paid_ref),
  };
}

const cell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/** The payroll register as CSV, without salary columns: those need the Director's approval. */
export function payrollCsv(rows: readonly PayStaff[]): string {
  const lines = rows.map((s) => [s.id, s.name, s.department, s.employment].map(cell).join(','));
  return ['Staff ID,Name,Department,Type', ...lines].join('\n');
}
