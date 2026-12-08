/**
 * Maple's own payroll (GET /api/v1/command/payroll/) as the design's Corporate Payroll page shows it: this month's
 * figures counted from the staff Maple stores, each person's payslip and why their pay is flagged, and the monthly
 * runs with their approvers. Amounts are whole shillings. Nothing stores a whole-company headcount, a payroll
 * calendar, statutory payments or journals, so none of them is drawn.
 */
import type { Kpi } from '@/features/command/kit/CmdParts';
import { type Part, ugx } from '@/features/command/finance/FinParts';
import { Maple } from '@/constants/maple';
import type { Tone } from '@/features/portal/tokens';
import type { components } from '@/lib/api/schema';

export type PayrollApi = components['schemas']['MaplePayroll'];
type ApiPerson = components['schemas']['MapleStaffPay'];
type ApiRun = components['schemas']['MaplePayrollRun'];
export type RunStatus = 'Draft' | 'Pending' | 'Approved' | 'Paid';

export interface StaffRow {
  ref: string;
  name: string;
  department: string;
  departmentTone: Tone;
  employment: 'Permanent' | 'Contract';
  gross: number;
  paye: number;
  nssf: number;
  wht: number;
  deductions: number;
  net: number;
  nssfEmployer: number;
  benefits: number;
  cost: number;
  photo?: { uri: string };
  /** Why their pay needs a look before the next run, or empty. */
  flag: string;
  /** "OK", "New" or the change since the last run, "+20%". */
  check: string;
  checkTone: Tone;
  /** Oldest first: "Jan 1, 2026 – UGX 7,000,000 (Annual review 2026)". */
  history: string[];
}

export interface RunRow {
  period: string;
  label: string;
  status: RunStatus;
  tone: Tone;
  cost: number;
  net: number;
  staff: number;
  approvals: readonly string[];
  /** Who prepared or approved it. */
  who: string;
}

export interface PayrollView {
  kpis: Kpi[];
  staff: StaffRow[];
  runs: RunRow[];
  /** The run still being prepared, if any. */
  draft?: RunRow;
  /** "Name: why", for each person whose pay is flagged. */
  flagged: string[];
  breakdown: Part[];
  cost: number;
  statutory: PayrollApi['statutory'];
  /** The runs oldest first: short month names and millions of shillings. */
  trend: { labels: string[]; net: number[]; cost: number[] };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MILLION = 1_000_000;
const DEPT_TONES: readonly Tone[] = ['blue', 'purple', 'green', 'orange', 'red'];
const STATUS: Readonly<Record<ApiRun['status'], { label: RunStatus; tone: Tone }>> = {
  draft: { label: 'Draft', tone: 'grey' },
  pending: { label: 'Pending', tone: 'orange' },
  approved: { label: 'Approved', tone: 'green' },
  paid: { label: 'Paid', tone: 'blue' },
};

/** A YYYY-MM month as "Dec 2026". */
export const periodLabel = (period: string): string => `${MONTHS[Number(period.slice(5, 7)) - 1] ?? period} ${period.slice(0, 4)}`;

const dayLabel = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const millions = (n: number) => Math.round((n / MILLION) * 10) / 10;
const shortMoney = (n: number) => `UGX ${(n / MILLION).toFixed(1)}M`;

/** The month after the newest run, or this month when there are none. */
export function nextPeriod(api: PayrollApi): string {
  const newest = api.runs.map((r) => r.period).sort().at(-1);
  if (!newest) return api.as_of.slice(0, 7);
  const year = Number(newest.slice(0, 4));
  const month = Number(newest.slice(5, 7));
  return month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, '0')}`;
}

function check(p: ApiPerson): { check: string; checkTone: Tone } {
  if (!p.flag) return { check: 'OK', checkTone: 'green' };
  if (p.change_pct === null || p.change_pct === undefined) return { check: 'New', checkTone: 'orange' };
  return { check: `${p.change_pct > 0 ? '+' : ''}${p.change_pct}%`, checkTone: 'orange' };
}

function personOf(p: ApiPerson, base: string, departments: readonly string[]): StaffRow {
  const s = p.payslip;
  return {
    ref: p.ref,
    name: p.name,
    department: p.department,
    departmentTone: DEPT_TONES[departments.indexOf(p.department) % DEPT_TONES.length] ?? 'blue',
    employment: p.employment === 'contract' ? 'Contract' : 'Permanent',
    gross: p.gross_ugx,
    paye: s.paye,
    nssf: s.nssf_employee,
    wht: s.wht,
    deductions: s.deductions,
    net: s.net,
    nssfEmployer: s.nssf_employer,
    benefits: s.benefits,
    cost: s.cost,
    photo: p.photo ? { uri: `${base}${p.photo}` } : undefined,
    flag: p.flag,
    ...check(p),
    history: p.history.map((h) => `${dayLabel(h.effective_on)} – ${ugx(h.gross_ugx)} (${h.reason}${h.approved_by ? `, approved by ${h.approved_by}` : ''})`),
  };
}

function runOf(r: ApiRun): RunRow {
  const s = STATUS[r.status];
  let who = `Prepared by ${r.prepared_by}`;
  if (r.status === 'draft') who = 'Draft – counted from the staff as they are';
  else if (r.approvals.length) who = `Approved by ${r.approvals.join(', ')}`;
  return { period: r.period, label: `${periodLabel(r.period)} Payroll`, status: s.label, tone: s.tone, cost: r.totals.cost, net: r.totals.net, staff: r.totals.staff, approvals: r.approvals, who };
}

export function payrollFromApi(api: PayrollApi, base: string): PayrollView {
  const departments = [...new Set(api.staff.map((p) => p.department))];
  const staff = api.staff.map((p) => personOf(p, base, departments));
  const runs = api.runs.map(runOf);
  const t = api.totals;
  const oldestFirst = [...runs].reverse();
  return {
    kpis: [
      { label: 'Monthly Payroll Cost', value: ugx(t.cost), icon: 'database', tone: 'purple' },
      { label: 'Employees', value: t.staff.toLocaleString('en-US'), caption: 'On the payroll', icon: 'people', tone: 'blue' },
      { label: 'Gross Salaries', value: ugx(t.gross), icon: 'layers', tone: 'green' },
      { label: 'Total Deductions', value: ugx(t.deductions), icon: 'shield', tone: 'orange', valueTone: 'red' },
      { label: 'Benefits (Employer)', value: ugx(t.benefits), icon: 'heart', tone: 'purple' },
      { label: 'Statutory Obligations', value: ugx(api.statutory.total), icon: 'building', tone: 'red', valueTone: 'red' },
      { label: 'Net Pay', value: ugx(t.net), icon: 'check', tone: 'green' },
    ],
    staff,
    runs,
    draft: runs.find((r) => r.status === 'Draft'),
    flagged: staff.filter((p) => p.flag).map((p) => `${p.name}: ${p.flag}`),
    breakdown: [
      { label: 'Gross Salaries', value: t.gross, color: Maple.blue, display: shortMoney(t.gross) },
      { label: 'Employer NSSF', value: t.nssf_employer, color: Maple.warning, display: shortMoney(t.nssf_employer) },
      { label: 'Benefits', value: t.benefits, color: Maple.successText, display: shortMoney(t.benefits) },
    ],
    cost: t.cost,
    statutory: api.statutory,
    trend: {
      labels: oldestFirst.map((r) => MONTHS[Number(r.period.slice(5, 7)) - 1] ?? r.period),
      net: oldestFirst.map((r) => millions(r.net)),
      cost: oldestFirst.map((r) => millions(r.cost)),
    },
  };
}
