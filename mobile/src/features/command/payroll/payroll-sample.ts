/** Three of Maple's staff, their runs, trend and calendar as GET /api/v1/command/payroll/ answers them, for the payroll tests. */
import type { PayrollApi } from './payroll-data';

type Slip = PayrollApi['staff'][number]['payslip'];

const slip = (gross: number, permanent: boolean): Slip => {
  if (!permanent) {
    const wht = Math.round(gross * 0.06);
    return { gross, paye: 0, nssf_employee: 0, wht, deductions: wht, net: gross - wht, nssf_employer: 0, benefits: 0, cost: gross };
  }
  const paye = ({ 12_500_000: 3_902_000, 9_600_000: 2_782_000 } as Record<number, number>)[gross] ?? 0;
  const nssf = Math.round(gross * 0.05);
  const benefits = Math.round(gross * 0.08);
  return { gross, paye, nssf_employee: nssf, wht: 0, deductions: paye + nssf, net: gross - paye - nssf, nssf_employer: nssf * 2, benefits, cost: gross + nssf * 2 + benefits };
};

const sum = (xs: readonly Slip[]): Slip => {
  const keys = Object.keys(xs[0]) as (keyof Slip)[];
  return Object.fromEntries(keys.map((k) => [k, xs.reduce((n, x) => n + x[k], 0)])) as unknown as Slip;
};

const naome = slip(12_500_000, true);
const grace = slip(9_600_000, true);
const samuel = slip(8_400_000, false);
const totals = { ...sum([naome, grace, samuel]), staff: 3 };

export const PAYROLL_API: PayrollApi = {
  as_of: '2026-12-09',
  staff: [
    {
      ref: 'MPL-0012', name: 'Naome Auma', department: 'Product & Technology', employment: 'permanent', gross_ugx: 12_500_000,
      photo: '/api/v1/site/assets/staff/mpl-0012.png', payslip: naome, previous_gross_ugx: 12_500_000, change_pct: 0, flag: '',
      history: [{ effective_on: '2026-01-01', gross_ugx: 12_500_000, reason: 'Annual review 2026', approved_by: '', by: '' }],
    },
    {
      ref: 'MPL-0034', name: 'Grace Nambasa', department: 'School Partnerships', employment: 'permanent', gross_ugx: 9_600_000,
      photo: '', payslip: grace, previous_gross_ugx: null, change_pct: null, flag: 'New on this payroll', history: [],
    },
    {
      ref: 'MPL-0089', name: 'Samuel Lutaaya', department: 'IT & Infrastructure', employment: 'contract', gross_ugx: 8_400_000,
      photo: '/api/v1/site/assets/staff/mpl-0089.png', payslip: samuel, previous_gross_ugx: 7_000_000, change_pct: 20, flag: 'Pay up 20.0% on the last run',
      history: [{ effective_on: '2026-01-01', gross_ugx: 7_000_000, reason: 'Annual review 2026', approved_by: '', by: '' }],
    },
  ],
  totals,
  statutory: {
    paye: totals.paye,
    nssf: totals.nssf_employee + totals.nssf_employer,
    wht: totals.wht,
    total: totals.paye + totals.nssf_employee + totals.nssf_employer + totals.wht,
    period: '2026-11',
    due_on: '2026-12-15',
    paid_ref: '',
    paid_on: '',
  },
  runs: [
    { period: '2026-12', kind: 'bonus', status: 'draft', prepared_by: 'Grace Nankya', approvals: [], totals: { ...sum([naome]), gross: 84_000_000, net: 84_000_000, cost: 84_000_000, staff: 0 } },
    { period: '2026-12', kind: 'salary', status: 'draft', prepared_by: 'Grace Nankya', approvals: [], totals: { ...totals, cost: 384_900_000 } },
    { period: '2026-11', kind: 'salary', status: 'approved', prepared_by: 'Grace Nankya', approvals: ['Denis Okello', 'Samuel Mugisha (CFO)'], totals: { ...sum([naome, slip(7_000_000, false)]), staff: 2, cost: 381_280_000 } },
    { period: '2026-10', kind: 'salary', status: 'paid', prepared_by: 'Grace Nankya', approvals: ['Denis Okello', 'Samuel Mugisha (CFO)'], totals: { ...sum([naome]), staff: 1 } },
  ],
  closed_period: '2026-11',
  by_month: [
    { period: '2026-09', net: 240_000_000, cost: 366_000_000 },
    { period: '2026-10', net: 245_000_000, cost: 374_000_000 },
    { period: '2026-11', net: 249_880_000, cost: 381_280_000 },
  ],
  last_year_cost: 360_378_072,
  calendar: [
    { label: 'Dec 2026 Payroll', run_on: '2026-12-26' },
    { label: 'Jan 2027 Payroll', run_on: '2027-01-24' },
    { label: 'Year-End Bonus', run_on: '2026-12-24' },
  ],
};
