/** Maple's own bills from the API: the figures, each bill with its approval trail, the category ring and the month bars. */
import { expensesFromApi } from './expenses-data';
import { EXPENSES_API } from './expenses-sample';

describe('Maple’s bills from the API', () => {
  it('gives the year’s figures and what is owed, counted by the API', () => {
    const v = expensesFromApi(EXPENSES_API);
    expect(v.kpis.map((k) => [k.label, k.value])).toEqual([
      ['Spent This Year', 'UGX 98,900,000'],
      ['Paid This Year', 'UGX 0'],
      ['Outstanding Payables', 'UGX 98,900,000'],
      ['Overdue', 'UGX 12,500,000'],
      ['Waiting for Approval', '1'],
    ]);
    expect(v.ap).toEqual({ total: 98_900_000, overdue: 12_500_000, dueWeek: 86_400_000, dueMonth: 0 });
  });

  it('shows each bill in the design’s words, with who did what and why a bill was rejected', () => {
    const [offsite, cloud, office] = expensesFromApi(EXPENSES_API).rows;
    expect([offsite.ref, offsite.date, offsite.due, offsite.status, offsite.tone, offsite.approvals]).toEqual(['EXP-2026-1843', 'Dec 7, 2026', 'Dec 1, 2026', 'Pending', 'orange', '1 of 2 approvals']);
    expect(offsite.history).toEqual(['Dec 7, 2026 – Recorded by Grace Nankya', 'Dec 7, 2026 – Approved by Denis Okello']);
    expect([cloud.status, cloud.tone, cloud.open]).toEqual(['Approved', 'blue', true]);
    expect([office.status, office.tone, office.open, office.receipt]).toEqual(['Rejected', 'red', false, false]);
    expect(office.history[1]).toBe('Nov 23, 2026 – Rejected by Denis Okello: Duplicate invoice');
  });

  it('draws only the categories with spending, and the months as short names in millions', () => {
    const v = expensesFromApi(EXPENSES_API);
    expect(v.categories.map((c) => [c.label, c.value])).toEqual([
      ['Cloud & Infra', 86_400_000],
      ['Admin & Operations', 12_500_000],
    ]);
    expect(v.trend).toEqual({ labels: ['Nov', 'Dec'], values: [0, 98.9] });
  });

  it('offers the cost centres the bills already use, in order', () => {
    expect(expensesFromApi(EXPENSES_API).costCentres).toEqual(['Operations', 'People & Culture', 'Technology']);
  });
});
