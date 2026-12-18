import { type ApiProfitabilityPage, profitabilityBooks, profitabilityPackCsv } from './profitability-data';

const SAMPLE_API: ApiProfitabilityPage = {
  ledger: {
    today: '2026-10-31',
    ledger: 'Maple Online School Ltd (Corporate)',
    financial_year: 'FY 2026',
    journal_count: 1,
    preparer: 'Grace Nankya',
    approvers: ['Denis Okello'],
    accounts: [
      { code: '4000', name: 'Subscriptions', type: 'Income', sub: 'Core Revenue', status: 'Active' },
      { code: '5100', name: 'Teacher Payouts', type: 'Expense', sub: 'Cost of Sales', status: 'Active' },
      { code: '6200', name: 'Cloud & Infrastructure', type: 'Expense', sub: 'Operating', status: 'Active' },
      { code: '6210', name: 'AI & Direct Tools', type: 'Expense', sub: 'Operating', status: 'Active' },
      { code: '6300', name: 'Marketing & Growth', type: 'Expense', sub: 'Operating', status: 'Active' },
      { code: '6000', name: 'Salaries & Benefits', type: 'Expense', sub: 'Operating', status: 'Active' },
    ],
    entries: [
      {
        id: 'JE-2026-0001',
        date: '2026-10-01',
        description: 'YTD Revenue & Costs',
        source: 'Manual',
        status: 'Posted',
        created_by: 'Grace',
        lines: [
          { account: '4000', debit: 0, credit: 1_000_000_000 },
          { account: '5100', debit: 300_000_000, credit: 0 },
          { account: '6200', debit: 80_000_000, credit: 0 },
          { account: '6210', debit: 20_000_000, credit: 0 },
          { account: '6300', debit: 50_000_000, credit: 0 },
          { account: '6000', debit: 150_000_000, credit: 0 },
        ],
      },
    ],
    periods: [{ name: 'Oct 2026', start: '2026-10-01', end: '2026-10-31', status: 'Open' }],
    bank: { account: 'Stanbic Bank (UG)', code: '1100', statement: 5_920_400_000, income: '4900', charges: '6800' },
    bank_items: [],
    income_trend: { labels: [], revenue: [], expenses: [] },
    last_year: { assets: 0, revenue: 0, expenses: 0, surplus: 0 },
  },
  learners: { paying: 10_000, new_ytd: 2_500, monthly_churn: 0.032, months: 10 },
  dimensions: {
    'By Region': [
      { name: 'Uganda', revenue: 60, direct: 60, learners: 60 },
      { name: 'Kenya', revenue: 40, direct: 40, learners: 40 },
    ],
    'By Curriculum': [{ name: 'UNEB (Uganda)', revenue: 100, direct: 100, learners: 100 }],
    'By Subscription Plan': [{ name: 'Standard', revenue: 100, direct: 100, learners: 100 }],
    'By Channel': [{ name: 'Direct (Web & App)', revenue: 100, direct: 100, learners: 100 }],
  },
  cost_split: [
    { account: '6200', parts: [{ name: 'Cloud & Infrastructure', amount: 80_000_000, icon: 'cloud' }] },
    { account: '6210', parts: [{ name: 'AI Usage', amount: 20_000_000, icon: 'sparkle' }] },
    { account: '5100', parts: [{ name: 'Teacher Payouts', amount: 300_000_000, icon: 'people' }] },
  ],
  courses: [{ name: 'Mathematics (UNEB)', learners: 4_000, revenue: 400_000_000, direct_ratio: 0.36 }],
  profit_trend: { labels: ['Jan', 'Feb'], revenue: [480, 520], direct: [190, 210] },
  periods: ['Jan 1 – Oct 31, 2026 (YTD)'],
  summary: {
    revenue: 1_000_000_000,
    direct: 400_000_000,
    acquisition: 50_000_000,
    overhead: 150_000_000,
    gross_profit: 600_000_000,
    contribution: 550_000_000,
    operating_profit: 400_000_000,
    split_ties_to_ledger: true,
  },
};

describe('profitabilityBooks', () => {
  it('maps the Go API response onto ProfitabilityDesk data and exports CSV', () => {
    const books = profitabilityBooks(SAMPLE_API);
    expect(books.ops.learners.paying).toBe(10_000);
    expect(books.ops.learners.monthlyChurn).toBe(0.032);
    expect(books.ops.dimensions['By Region']).toHaveLength(2);
    expect(books.ops.costSplit).toHaveLength(3);
    expect(books.ops.courses[0].name).toBe('Mathematics (UNEB)');
    expect(books.periods).toEqual(['Jan 1 – Oct 31, 2026 (YTD)']);

    const csv = profitabilityPackCsv(books.ledger, books.ops, books.periods[0]);
    expect(csv).toContain('By Region,Uganda');
    expect(csv).toContain('Cost Structure,6200,Cloud & Infrastructure');
    expect(csv).toContain('Unit Economics');
  });
});
