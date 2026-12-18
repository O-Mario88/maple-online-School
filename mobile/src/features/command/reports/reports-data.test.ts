import { type ApiReportsPage, reportsBooks, reportsPackCsv } from './reports-data';

const SAMPLE: ApiReportsPage = {
  ledger: {
    today: '2026-10-31',
    ledger: 'MAPLE-CORP',
    financial_year: 'Jan 1, 2026 – Dec 31, 2026',
    journal_count: 1248,
    preparer: 'Grace Nankya',
    approvers: ['Sarah Namukasa', 'Denis Okello'],
    accounts: [
      { code: '1100', name: 'Bank – Stanbic (UGX)', type: 'Asset', sub: 'Cash & Bank', status: 'Active' },
      { code: '3000', name: 'Share Capital', type: 'Equity', sub: 'Capital', status: 'Active' },
      { code: '4000', name: 'Subscription Revenue', type: 'Income', sub: 'Revenue', status: 'Active' },
      { code: '6000', name: 'Salaries & Benefits', type: 'Expense', sub: 'Operating', status: 'Active' },
    ],
    entries: [
      {
        id: 'JRN-010248',
        date: '2026-10-29',
        description: 'Record platform subscription revenue (Oct)',
        source: 'Subscriptions',
        status: 'Posted',
        created_by: 'System',
        posted_by: 'System',
        lines: [
          { account: '1100', debit: 480_000_000, credit: 0 },
          { account: '4000', debit: 0, credit: 480_000_000 },
        ],
      },
    ],
    periods: [{ name: 'Oct 2026', start: '2026-10-01', end: '2026-10-31', status: 'Open' }],
    bank: { account: 'Corporate Main Account – Stanbic Bank (UGX)', code: '1100', statement: 480_000_000, income: '4900', charges: '6800' },
    bank_items: [],
    income_trend: { labels: ['Sep', 'Oct'], revenue: [910, 480], expenses: [590, 492] },
    last_year: { assets: 0, revenue: 0, expenses: 0, surplus: 0 },
  },
  prior_year: { '4000': 400_000_000, '6000': 200_000_000 },
  cash_flow_ytd: { operating: 3_420_000_000, investing: -1_240_000_000, financing: -320_000_000 },
  periods: ['Jan 1 – Oct 31, 2026 (YTD)', 'Oct 1 – Oct 31, 2026'],
  generated: [
    {
      id: 'RPT-2026-0041',
      kind: 'Profit & Loss',
      period: 'Jan 1 – Oct 31, 2026 (YTD)',
      format: 'PDF (signed)',
      by: 'Denis Okello',
      at: 'Oct 31, 2026 10:24',
      entries: 1,
      checksum: 'a1b2c3d4',
      headline: 480_000_000,
    },
  ],
  checksum: 'a1b2c3d4',
  entries_count: 1,
};

describe('reportsBooks and reportsPackCsv', () => {
  it('maps the Go API response onto ReportsDesk data cleanly', () => {
    const out = reportsBooks(SAMPLE);
    expect(out.ledger.LEDGER).toBe('MAPLE-CORP');
    expect(out.planning.priorYear['4000']).toBe(400_000_000);
    expect(out.planning.cashFlowYtd.operating).toBe(3_420_000_000);
    expect(out.planning.statementsList).toHaveLength(5);
    expect(out.planning.managementReports).toHaveLength(7);
    expect(out.generated).toHaveLength(1);
    expect(out.generated[0].id).toBe('RPT-2026-0041');
  });

  it('builds a CSV financial statements pack from live ledger accounts', () => {
    const out = reportsBooks(SAMPLE);
    const csv = reportsPackCsv(out.ledger, out.planning, out.planning.periods[0]);
    expect(csv).toContain('Statement,Account Code,Item,Current (UGX),Prior Year (UGX)');
    expect(csv).toContain('Subscription Revenue');
    expect(csv).toContain('480000000');
  });
});
