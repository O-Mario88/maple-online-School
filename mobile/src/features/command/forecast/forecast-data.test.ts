import { type ApiForecastPage, forecastBooks, forecastPackCsv } from './forecast-data';

const SAMPLE_API: ApiForecastPage = {
  ledger: {
    today: '2026-10-31',
    ledger: 'Maple Online School Ltd (Corporate)',
    financial_year: 'FY 2026',
    journal_count: 1,
    preparer: 'Grace Nankya',
    approvers: ['Denis Okello'],
    accounts: [
      { code: '1100', name: 'Stanbic Bank', type: 'Asset', sub: 'Cash & Bank', status: 'Active' },
      { code: '2100', name: 'Accounts Payable', type: 'Liability', sub: 'Current', status: 'Active' },
    ],
    entries: [
      {
        id: 'JE-2026-0001',
        date: '2026-10-01',
        description: 'Opening Balances',
        source: 'Opening',
        status: 'Posted',
        created_by: 'Grace',
        lines: [
          { account: '1100', debit: 5_920_400_000, credit: 0 },
          { account: '2100', debit: 0, credit: 2_000_000_000 },
        ],
      },
    ],
    periods: [{ name: 'Oct 2026', start: '2026-10-01', end: '2026-10-31', status: 'Open' }],
    bank: { account: 'Stanbic Bank (UG)', code: '1100', statement: 5_920_400_000, income: '4900', charges: '6800' },
    bank_items: [],
    income_trend: { labels: [], revenue: [], expenses: [] },
    last_year: { assets: 0, revenue: 0, expenses: 0, surplus: 0 },
  },
  months: ['Nov 2026', 'Dec 2026'],
  plan: [
    { name: 'Subscriptions (Schools & Learners)', kind: 'revenue', values: [567_000_000, 601_000_000] },
    { name: 'Teacher Payouts (Independent)', kind: 'variable', values: [180_000_000, 192_000_000] },
    { name: 'Salaries & Benefits (Corporate)', kind: 'fixed', values: [384_000_000, 386_000_000] },
  ],
  treasury: {
    opening: 5_920_400_000,
    opening_label: 'Opening Cash (Nov 1, 2026)',
    collected_in_month: 0.8,
    last_revenue: 480_000_000,
    capex: [0, 120_000_000],
    financing: [175_000_000, 175_000_000],
    runway_target: 12,
    reserve_months: 3,
    liquidity_target: 1.5,
    last_year: { revenue: 11_376_000_000, expenses: 8_078_880_000 },
  },
  custom_scenario: { name: 'Custom', note: '+10% rev, −5% fixed', revenue: 1.1, fixed: 0.95 },
  last_run: {
    id: 'FCT-2026-0001',
    scenario_key: 'base',
    scenario_name: 'Base Case',
    revenue_factor: 1,
    fixed_factor: 1,
    collected_in_month: 0.8,
    revenue: 1_168_000_000,
    expenses: 1_142_000_000,
    surplus: 26_000_000,
    closing_cash: 5_441_600_000,
    runway_months: 7.4,
    by: 'Grace Nankya',
    at: 'Dec 14, 2026 08:40',
  },
  runs: [],
  periods: ['Nov 2026 – Dec 2026'],
};

describe('forecastBooks', () => {
  it('maps the Go API forecast response and builds the CSV pack', () => {
    const books = forecastBooks(SAMPLE_API);
    expect(books.planning.months).toEqual(['Nov 2026', 'Dec 2026']);
    expect(books.planning.plan).toHaveLength(3);
    expect(books.planning.treasury.collectedInMonth).toBe(0.8);
    expect(books.customScenario.revenue).toBe(1.1);
    expect(books.lastRunAt).toBe('Dec 14, 2026 08:40');

    const csv = forecastPackCsv(books.planning, books.customScenario, books.planning.treasury.collectedInMonth, books.periods[0]);
    expect(csv).toContain('Subscriptions (Schools & Learners)');
    expect(csv).toContain('Cash Flow,Nov 2026 – Dec 2026,Closing Cash');
    expect(csv).toContain('Collected in month (80%)');
  });
});
