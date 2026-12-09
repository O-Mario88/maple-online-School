import { Maple } from '@/constants/maple';

import { payrollBooks, payrollCsv } from './payroll-data';
import { PAYROLL_API } from './payroll-sample';

const BASE = 'http://api.test';

describe('Maple’s payroll from the API, as the design draws it', () => {
  const b = payrollBooks(PAYROLL_API, BASE);

  it('draws each person with their pay, history and photo from the API', () => {
    const [naome, grace, samuel] = b.staff;
    expect(naome).toMatchObject({ id: 'MPL-0012', name: 'Naome Auma', employment: 'Permanent', country: 'UG', gross: 12_500_000 });
    expect(naome.history).toEqual([{ effective: '2026-01-01', gross: 12_500_000, reason: 'Annual review 2026' }]);
    expect(naome.photo).toEqual({ uri: `${BASE}/api/v1/site/assets/staff/mpl-0012.png` });
    expect(grace.photo).toBeUndefined();
    expect(samuel.employment).toBe('Contract');
  });

  it('compares each person with the last closed run, and someone new with nothing', () => {
    expect(b.previousGross).toEqual({ 'MPL-0012': 12_500_000, 'MPL-0089': 7_000_000 });
  });

  it('counts the company’s totals, brought forward included, and names the closed month on the cost card', () => {
    expect(b.payTotals).toMatchObject({ employees: 3, gross: PAYROLL_API.totals.gross, cost: PAYROLL_API.totals.cost });
    expect(b.payStats.map((k) => k.label)).toEqual(['Payroll Cost (Nov)', 'Employees', 'Gross Salaries', 'Total Deductions', 'Benefits (Employer)', 'Statutory Obligations', 'Net Pay']);
    expect(b.payStats[0]).toMatchObject({ delta: '5.8%', down: false, icon: 'database', tone: 'purple' });
    expect(b.payStats[1]).toMatchObject({ value: '3', caption: 'Active' });
  });

  it('lists this cycle’s runs: the closed month, the draft and the bonus, oldest first', () => {
    expect(b.runs.map((r) => [r.period, r.label, r.status, r.amount, r.ref])).toEqual([
      ['Nov 2026', 'Nov 2026 Payroll', 'Approved', 381_280_000, '2026-11'],
      ['Dec 2026', 'Dec 2026 Payroll (Draft)', 'Draft', 384_900_000, '2026-12'],
      ['Dec 2026 Bonus', 'Year-End Bonus (Dec)', 'Draft', 84_000_000, undefined],
    ]);
    expect(b.runs[0]).toMatchObject({ preparedBy: 'Grace Nankya', approvals: ['Denis Okello', 'Samuel Mugisha (CFO)'] });
  });

  it('offers a draft for the next month when there is none yet', () => {
    const runs = PAYROLL_API.runs.filter((r) => !(r.kind === 'salary' && r.period === '2026-12'));
    const draft = payrollBooks({ ...PAYROLL_API, runs }, BASE).runs.find((r) => r.period === 'Dec 2026');
    expect(draft).toMatchObject({ label: 'Dec 2026 Payroll (Draft)', status: 'Draft', amount: PAYROLL_API.totals.cost, ref: '2026-12', preparedBy: '' });
  });

  it('names the months the page shows', () => {
    expect(b.months).toEqual({ closed: 'Nov 2026', closedName: 'November', draft: 'Dec 2026', due: 'Dec 15', dueFull: 'Dec 15, 2026', effective: '2026-12-01' });
    expect(b.statutoryPaid).toBe(false);
    expect(payrollBooks({ ...PAYROLL_API, statutory: { ...PAYROLL_API.statutory, paid_ref: '2260001234567' } }, BASE).statutoryPaid).toBe(true);
  });

  it('draws the trend in millions and the calendar in days from today', () => {
    expect(b.payTrend).toEqual({ labels: ['Sep', 'Oct', 'Nov'], net: [240, 245, 249.88], total: [366, 374, 381.28] });
    expect(b.calendar).toEqual([
      { label: 'Dec 2026 Payroll', run: 'Dec 26, 2026', inDays: 17, color: Maple.successText },
      { label: 'Jan 2027 Payroll', run: 'Jan 24, 2027', inDays: 46, color: Maple.blue },
      { label: 'Year-End Bonus', run: 'Dec 24, 2026', inDays: 15, color: Maple.blue },
    ]);
  });

  it('exports the register without salary columns', () => {
    const csv = payrollCsv([...b.staff, { ...b.staff[0], name: 'Okello, Peter' }]);
    expect(csv.split('\n')).toEqual([
      'Staff ID,Name,Department,Type',
      'MPL-0012,Naome Auma,Product & Technology,Permanent',
      'MPL-0034,Grace Nambasa,School Partnerships,Permanent',
      'MPL-0089,Samuel Lutaaya,IT & Infrastructure,Contract',
      'MPL-0012,"Okello, Peter",Product & Technology,Permanent',
    ]);
  });
});
