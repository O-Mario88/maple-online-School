import { Maple } from '@/constants/maple';

import { expensesBooks, expensesCsv } from './expenses-data';
import { EXPENSES_API } from './expenses-sample';

describe('the Expenses page from the API', () => {
  const d = expensesBooks(EXPENSES_API);

  it('gives each bill the design’s shape, with its trail in the design’s words', () => {
    const [paid, pending, approved, rejected] = d.expenses;
    expect(paid).toMatchObject({ id: 'EXP-2026-1842', date: '2026-12-06', due: '2026-12-13', category: 'Cloud & Infra', vendor: 'Amazon Web Services', costCentre: 'Technology', amount: 86_400_000, receipt: true, status: 'Paid' });
    expect(paid.history.map((h) => `${h.action} by ${h.by} on ${h.at}`)).toEqual([
      'Recorded by Grace Nankya on 2026-12-06',
      'Approved (1 of 2) by Denis Okello on 2026-12-06',
      'Approved (2 of 2) by Samuel Mugisha on 2026-12-06',
      'Paid by Denis Okello on 2026-12-07',
    ]);
    expect(pending.status).toBe('Pending');
    expect(approved.history[1].action).toBe('Approved');
    expect(rejected.history[1].action).toBe('Rejected: Duplicate invoice');
    expect(d.TODAY).toBe('2026-12-08');
  });

  it('counts the year, what is owed and the budget as the API does', () => {
    expect(d.expTotals).toEqual({ count: 1842, spent: 2_846_320_000, paid: 2_316_400_000, budget: 3_200_000_000, ap: { total: 324_600_000, overdue: 56_400_000, dueWeek: 96_000_000, dueMonth: 172_200_000 } });
  });

  it('draws the tiles the design draws, with the change on last year and the month’s recurring bills', () => {
    expect(d.expStats.map((s) => s.label)).toEqual(['Total Expenses (YTD)', 'Paid Expenses', 'Outstanding Payables', 'Recurring (Monthly)', 'Budget (YTD)', 'Budget Utilization']);
    expect(d.expStats[0]).toMatchObject({ delta: '12.8%', down: false, icon: 'layers', tone: 'blue' });
    expect(d.expStats[3]).toMatchObject({ value: 'UGX 534,280,000', icon: 'calendar', tone: 'purple' });
    expect(d.expStats[4]).toMatchObject({ value: 'UGX 3,200,000,000', icon: 'chart', tone: 'blue' });
    expect(d.expStats[2]).toMatchObject({ icon: 'clock', tone: 'orange', valueTone: 'orange' });
    expect(expensesBooks({ ...EXPENSES_API, year: { ...EXPENSES_API.year, spent_last_year: 0 } }).expStats[0].delta).toBeUndefined();
  });

  it('names the categories as the design does, largest first and Other last', () => {
    expect(d.expByCategory.map((c) => c.label)).toEqual([
      'Cloud & Infrastructure', 'Salaries & Benefits', 'Software & AI Tools', 'Marketing & Growth', 'Contractors & Services', 'Admin & Operations', 'Other',
    ]);
    expect(d.expByCategory[0]).toEqual({ label: 'Cloud & Infrastructure', value: 814_200_000, color: Maple.blue });
    expect(d.expByCategory[6].color).toBe(Maple.muted);
  });

  it('shows the last ten months in millions with their budgets', () => {
    expect(d.expTrend.labels).toEqual(['Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']);
    expect(d.expTrend.actual).toEqual([150, 165, 180, 185, 220, 230, 250, 270, 310, 330]);
    expect(d.expTrend.budget).toEqual([190, 230, 240, 250, 275, 285, 295, 305, 320, 345]);
  });

  it('lists the recurring bills, the cost centres and no one else to approve as', () => {
    expect(d.recurring[0]).toEqual({ name: 'AWS Cloud Hosting', amount: 86_400_000, badge: 'aws', color: Maple.warning });
    expect(d.costCentres).toEqual(['Technology', 'People & Culture', 'Finance']);
    expect(d.approvers).toEqual([]);
  });

  it('exports the bills shown, each with its receipt and approval history', () => {
    const csv = expensesCsv(d.expenses.slice(0, 1));
    expect(csv.split('\n')[0]).toBe('Date,Expense,Category,Vendor,Cost Center,Amount (UGX),Due,Receipt,Status,Approval History');
    expect(csv.split('\n')[1]).toBe('2026-12-06,Cloud Hosting – Oct 2026,Cloud & Infra,Amazon Web Services,Technology,86400000,2026-12-13,Yes,Paid,2026-12-06 Recorded by Grace Nankya; 2026-12-06 Approved (1 of 2) by Denis Okello; 2026-12-06 Approved (2 of 2) by Samuel Mugisha; 2026-12-07 Paid by Denis Okello');
    expect(expensesCsv([{ ...d.expenses[0], vendor: 'Acme, Ltd' }]).split('\n')[1]).toContain(',"Acme, Ltd",');
  });
});
