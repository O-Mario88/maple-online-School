import { nextPeriod, payrollFromApi, periodLabel } from './payroll-data';
import { PAYROLL_API } from './payroll-sample';

const BASE = 'http://api.test';

describe('Maple’s payroll from the API', () => {
  const v = payrollFromApi(PAYROLL_API, BASE);

  it('counts the figures from the stored staff, not a whole-company sample', () => {
    expect(v.kpis.map((k) => k.label)).toEqual(['Monthly Payroll Cost', 'Employees', 'Gross Salaries', 'Total Deductions', 'Benefits (Employer)', 'Statutory Obligations', 'Net Pay']);
    expect(v.kpis[0].value).toBe(`UGX ${PAYROLL_API.totals.cost.toLocaleString('en-US')}`);
    expect(v.kpis[1].value).toBe('3');
    expect(v.kpis[2].value).toBe('UGX 30,500,000');
  });

  it('draws each person with their payslip, their photo from the API and why their pay is flagged', () => {
    const [naome, grace, samuel] = v.staff;
    expect(naome).toMatchObject({ ref: 'MPL-0012', employment: 'Permanent', net: 7_973_000, check: 'OK', checkTone: 'green' });
    expect(naome.photo).toEqual({ uri: `${BASE}/api/v1/site/assets/staff/mpl-0012.png` });
    expect(grace.photo).toBeUndefined();
    expect(grace).toMatchObject({ check: 'New', checkTone: 'orange', flag: 'New on this payroll' });
    expect(samuel).toMatchObject({ employment: 'Contract', check: '+20%', checkTone: 'orange', wht: 504_000 });
    expect(samuel.history).toEqual(['Jan 1, 2026 – UGX 7,000,000 (Annual review 2026)']);
    expect(v.flagged).toEqual(['Grace Nambasa: New on this payroll', 'Samuel Lutaaya: Pay up 20.0% on the last run']);
  });

  it('lists the runs with their month, state and approvers, and finds the open draft', () => {
    expect(v.runs.map((r) => [r.label, r.status, r.cost])).toEqual([
      ['Dec 2026 Payroll', 'Draft', PAYROLL_API.totals.cost],
      ['Nov 2026 Payroll', 'Approved', PAYROLL_API.runs[1].totals.cost],
    ]);
    expect(v.runs[1].who).toBe('Approved by Denis Okello, Samuel Mugisha (CFO)');
    expect(v.runs[0].who).toBe('Draft – counted from the staff as they are');
    expect(v.draft?.period).toBe('2026-12');
    expect(v.trend.labels).toEqual(['Nov', 'Dec']);
  });

  it('names months and the next one to pay', () => {
    expect(periodLabel('2026-12')).toBe('Dec 2026');
    expect(nextPeriod(PAYROLL_API)).toBe('2027-01');
    expect(nextPeriod({ ...PAYROLL_API, runs: [] })).toBe('2026-12');
  });
});
