import { type ApiLedgerPage, ledgerBooks, ledgerCsv } from './ledger-data';

const SAMPLE: ApiLedgerPage = {
  today: '2026-10-31',
  ledger: 'MAPLE-CORP',
  financial_year: 'Jan 1, 2026 – Dec 31, 2026',
  journal_count: 1248,
  preparer: 'Grace Nankya',
  approvers: ['Sarah Namukasa', 'Denis Okello'],
  accounts: [
    { code: '1100', name: 'Bank – Stanbic (UGX)', type: 'Asset', sub: 'Cash & Bank', status: 'Active' },
    { code: '4000', name: 'Subscription Revenue', type: 'Income', sub: 'Revenue', status: 'Active' },
  ],
  entries: [
    {
      id: 'JRN-010248',
      date: '2026-10-29',
      description: 'Record platform subscription revenue (Oct)',
      source: 'Subscriptions',
      route: '/command/finance/subscriptions',
      status: 'Posted',
      created_by: 'System',
      posted_by: 'System',
      posted_at: '2026-10-29',
      lines: [
        { account: '1100', debit: 480_000_000, credit: 0 },
        { account: '4000', debit: 0, credit: 480_000_000 },
      ],
    },
  ],
  periods: [
    { name: 'Sep 2026', start: '2026-09-01', end: '2026-09-30', status: 'Closed', requested_by: 'Grace Nankya', closed_by: 'Denis Okello' },
    { name: 'Oct 2026', start: '2026-10-01', end: '2026-10-31', status: 'Open' },
  ],
  bank: { account: 'Corporate Main Account – Stanbic Bank (UGX)', code: '1100', statement: 5_920_400_000, income: '4900', charges: '6800' },
  bank_items: [{ id: 'BI-1', description: 'Interest credited by Stanbic, Oct 31', amount: 2_400_000, booked: false }],
  income_trend: { labels: ['Sep', 'Oct'], revenue: [910, 480], expenses: [590, 492] },
  last_year: { assets: 4_100_000_000, revenue: 2_900_000_000, expenses: 2_100_000_000, surplus: 800_000_000 },
};

describe('ledgerBooks and ledgerCsv', () => {
  it("carries last year's statement figures for the tiles' changes", () => {
    expect(ledgerBooks(SAMPLE).lastYear).toEqual({ assets: 4_100_000_000, revenue: 2_900_000_000, expenses: 2_100_000_000, surplus: 800_000_000 });
  });

  it('maps the Go API response onto the approved LedgerBooks shape', () => {
    const books = ledgerBooks(SAMPLE);
    expect(books.TODAY).toBe('2026-10-31');
    expect(books.LEDGER).toBe('MAPLE-CORP');
    expect(books.journalCount).toBe(1248);
    expect(books.accounts).toHaveLength(2);
    expect(books.entries).toHaveLength(1);
    expect(books.entries[0].createdBy).toBe('System');
    expect(books.periods[0].closedBy).toBe('Denis Okello');
    expect(books.groups).toHaveLength(6);
    expect(books.bankItems[0].id).toBe('BI-1');
  });

  it('builds a clean CSV export of ledger journals', () => {
    const books = ledgerBooks(SAMPLE);
    const csv = ledgerCsv(books.entries);
    expect(csv).toContain('Journal No,Date,Description,Source,Status,Debit (UGX),Credit (UGX),Created By,Posted By');
    expect(csv).toContain('JRN-010248');
    expect(csv).toContain('480000000');
  });
});
