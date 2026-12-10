import { Maple } from '@/constants/maple';
import type { components } from '@/lib/api/schema';

import { balanceShares, designBill, journalRow, overviewStats, recentTransactions, reportKind, shortMoney, statementView, trendBars } from './accounting-design';

type ApiEntry = components['schemas']['BooksEntry'];

const entry = (over: Partial<ApiEntry>): ApiEntry => ({
  approval: { needed: false, approved_by: '', approved_at: null, rejected_by: '', rejection: '' },
  id: 1,
  number: 'JE-1023',
  date: '2026-12-09',
  description: 'School Fees Collection',
  notes: '',
  status: 'posted',
  recurring: false,
  reverses: null,
  reversed_by: null,
  created_by: 'Sarah Namutebi',
  created_at: '2026-12-09T07:00:00Z',
  posted_by: 'Sarah Namutebi',
  posted_at: '2026-12-09T07:00:00Z',
  attachments: [],
  lines: [
    { account: '1001', debit_minor: 450_000, credit_minor: 0 },
    { account: '4101', debit_minor: 0, credit_minor: 450_000 },
  ],
  ...over,
});

describe('the Accounting overview from the books API', () => {
  it('writes the term figures as the design does, with the change since last term and the budget used', () => {
    const stats = overviewStats({ income_minor: 185_600_000, expenses_minor: 123_400_000 }, { income_minor: 165_714_286, expenses_minor: 117_523_810 }, { budget_minor: 134_130_435, spent_minor: 123_400_000 });
    expect(stats.map((s) => [s.value, s.short, s.label, s.sub])).toEqual([
      ['UGX 185,600,000', 'UGX 185.6M', 'Total Income', '↑ 12% from last term'],
      ['UGX 123,400,000', 'UGX 123.4M', 'Total Expenses', '↑ 5% from last term'],
      ['UGX 62,200,000', 'UGX 62.2M', 'Surplus / Deficit', '↑ 29% from last term'],
      ['92%', '92%', 'Budget Utilization', 'On Track'],
    ]);
    expect(stats[3].progress).toBeCloseTo(0.92, 2);
    expect(stats[1].subTone).toBe('red');
  });

  it('says so when there is no term before, a deficit, or no budget', () => {
    const stats = overviewStats({ income_minor: 14_130_000, expenses_minor: 17_470_000 }, null, null);
    expect(stats[0].sub).toBe('No figures for last term');
    expect(stats[2].value).toBe('-UGX 3,340,000');
    expect(stats[2].short).toBe('-UGX 3.3M');
    expect(stats[3]).toMatchObject({ value: '-', sub: 'No budget set', progress: 0 });
    expect(overviewStats({ income_minor: 1, expenses_minor: 110 }, null, { budget_minor: 100, spent_minor: 110 })[3]).toMatchObject({ value: '110%', sub: 'Over budget', subTone: 'red' });
  });

  it('shares the balance sheet out by sub-category, equity together, adding up to 100%', () => {
    const shares = balanceShares([
      { kind: 'asset', sub: 'Current Assets', balance_minor: 110_380_000 },
      { kind: 'asset', sub: 'Fixed Assets', balance_minor: 352_000_000 },
      { kind: 'liability', sub: 'Current Liabilities', balance_minor: 39_400_000 },
      { kind: 'equity', sub: 'Capital & Reserves', balance_minor: 18_600_000 },
      { kind: 'equity', sub: 'Retained Earnings', balance_minor: 5_600_000 },
    ]);
    expect(shares.map((s) => [s.label, s.pct])).toEqual([
      ['Current Assets', 21],
      ['Fixed Assets', 67],
      ['Current Liabilities', 7],
      ['Equity', 5],
    ]);
    expect(shares.map((s) => s.color)).toEqual([Maple.successText, Maple.blue, Maple.warning, Maple.blue]);
  });

  it('draws the trend in millions up to this month, with room above the tallest bar', () => {
    const months = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, income_minor: (i + 1) * 1_000_000, expenses_minor: 2_340_000 }));
    const bars = trendBars({ year: 2026, months }, new Date('2026-10-05T10:00:00Z'));
    expect(bars.labels).toEqual(['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct']);
    expect(bars.income.at(-1)).toBe(10);
    expect(bars.expenses[0]).toBe(2.3);
    expect(bars.max).toBe(12);
    expect(trendBars({ year: 2026, months: [{ month: 12, income_minor: 0, expenses_minor: 17_470_000 }] }, new Date('2026-12-10T10:00:00Z')).max).toBe(30);
    expect(trendBars({ year: 2025, months }, new Date('2026-10-05T10:00:00Z')).labels).toHaveLength(12);
  });

  it('shortens money as the design does', () => {
    expect(shortMoney(482_500_000)).toBe('UGX 482.5M');
    expect(shortMoney(950_000)).toBe('UGX 950K');
    expect(shortMoney(2_000_000_000)).toBe('UGX 2.0B');
  });

  it('shows a bill and a bank statement as the design draws them', () => {
    expect(
      designBill({ id: 3, number: 'B-0011', vendor: 'Safe Water Ltd', description: '', account: '5201', account_name: 'Water (NWSC)', amount_minor: 1_200_000, date: '2026-12-06', due: '2026-12-20', status: 'approved', approved_by: '', approved_at: null, paid_at: null, created_at: '2026-12-06T07:00:00Z', supplier: 0, supplier_invoice: '', paid_minor: 0, balance_minor: 1_200_000 }),
    ).toEqual({ id: 'B-0011', vendor: 'Safe Water Ltd', amount: 1_200_000, due: 'Dec 20, 2026', status: 'Approved' });
    expect(
      designBill({ id: 4, number: 'B-0012', vendor: 'Kampala Foods Ltd', description: '', account: '5205', account_name: 'Food', amount_minor: 900_000, date: '2026-12-06', due: '2026-12-20', status: 'part_paid', approved_by: '', approved_at: null, paid_at: null, created_at: '2026-12-06T07:00:00Z', supplier: 2, supplier_invoice: 'INV-778', paid_minor: 400_000, balance_minor: 500_000 }).status,
    ).toBe('Part Paid');
    const st = statementView({ id: 1, account: '1001', account_name: 'Cash at Bank', label: 'Stanbic Bank – Main Account', month: '2026-12', bank_minor: 13_140_000, book_minor: 12_840_000, lines: 20, matched: 19, unmatched_lines: 1, unreconciled_minor: 300_000, reconciled_at: null, newly_matched: 0 });
    expect(st).toEqual({ month: 'Dec, 2026', bank: 13_140_000, book: 12_840_000, unreconciled: 300_000, pct: 95, reconciled: false });
  });

  it('shows a journal entry as a row with its totals', () => {
    expect(journalRow(entry({}))).toEqual({ id: 'JE-1023', date: 'Dec 9, 2026', desc: 'School Fees Collection', debit: 450_000, credit: 450_000, status: 'Posted' });
  });

  it('names each report tile by the report the API makes', () => {
    expect(reportKind('Income & Expenditure')).toBe('income-expenditure');
    expect(reportKind('All Reports')).toBeNull();
  });

  it('lists recent transactions as money in or out of the bank, a transfer between banks as a swap', () => {
    const names = new Map([
      ['1001', 'Cash at Bank'],
      ['1002', 'Fees Account'],
      ['4101', 'Tuition Fees - Primary'],
      ['5301', 'Office Stationery'],
    ]);
    const cash = new Set(['1001', '1002']);
    const recent = recentTransactions(
      [
        entry({}),
        entry({ number: 'JE-1022', description: 'Stationery Purchase', lines: [{ account: '5301', debit_minor: 1_200_000, credit_minor: 0 }, { account: '1001', debit_minor: 0, credit_minor: 1_200_000 }] }),
        entry({ number: 'JE-1021', description: 'Bank Transfer', lines: [{ account: '1002', debit_minor: 3_000_000, credit_minor: 0 }, { account: '1001', debit_minor: 0, credit_minor: 3_000_000 }] }),
        entry({ number: 'JE-1020', status: 'draft' }),
      ],
      cash,
      names,
    );
    expect(recent.map((r) => [r.title, r.body, r.when, r.amount, r.in, r.icon])).toEqual([
      ['School Fees Collection', 'Tuition Fees - Primary', 'Dec 9, 2026', '+ UGX 450,000', true, 'arrowRight'],
      ['Stationery Purchase', 'Office Stationery', 'Dec 9, 2026', '- UGX 1,200,000', false, 'arrowLeft'],
      ['Bank Transfer', 'Fees Account', 'Dec 9, 2026', '+ UGX 3,000,000', true, 'swap'],
    ]);
  });
});
