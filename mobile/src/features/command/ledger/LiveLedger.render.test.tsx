import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';

import { ShellContext } from '@/components/ui/screen';

const mockFetch = jest.fn();

jest.mock('@/lib/api/client', () => ({
  API_URL: 'http://test-api',
  session: { fetch: (...args: unknown[]) => mockFetch(...args) },
}));
jest.mock('@/lib/auth/auth-context', () => ({
  useMe: () => ({ data: { full_name: 'Denis Okello', role: 'admin' } }),
}));
jest.mock('@/lib/inbox/queries', () => ({
  useUnreadCount: () => ({ data: 0 }),
}));
jest.mock('@/lib/toast', () => ({ toast: jest.fn() }));
jest.mock('@/lib/files/save-csv', () => ({ saveCsv: jest.fn(() => Promise.resolve()) }));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  usePathname: () => '/command/finance/accounting',
}));

// eslint-disable-next-line import/first -- load after mocks
import type { ApiLedgerPage } from './ledger-data';
// eslint-disable-next-line import/first -- load after mocks
import { LiveLedger } from './LiveLedger';

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response;
}

const INITIAL_PAGE: ApiLedgerPage = {
  today: '2026-10-31',
  ledger: 'MAPLE-CORP',
  financial_year: 'Jan 1, 2026 – Dec 31, 2026',
  journal_count: 1248,
  preparer: 'Grace Nankya',
  approvers: ['Sarah Namukasa', 'Denis Okello'],
  accounts: [
    { code: '1100', name: 'Bank – Stanbic (UGX)', type: 'Asset', sub: 'Cash & Bank', status: 'Active' },
    { code: '2100', name: 'Accounts Payable', type: 'Liability', sub: 'Payables', status: 'Active' },
    { code: '3000', name: 'Share Capital', type: 'Equity', sub: 'Capital', status: 'Active' },
    { code: '4000', name: 'Subscription Revenue', type: 'Income', sub: 'Revenue', status: 'Active' },
    { code: '4900', name: 'Other Income (Interest)', type: 'Income', sub: 'Other Income', status: 'Active' },
    { code: '6800', name: 'Bank Charges', type: 'Expense', sub: 'Operating', status: 'Active' },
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
  bank: { account: 'Corporate Main Account – Stanbic Bank (UGX)', code: '1100', statement: 482_000_000, income: '4900', charges: '6800' },
  bank_items: [{ id: 'BI-1', description: 'Interest credited by Stanbic, Oct 31', amount: 2_000_000, booked: false }],
  income_trend: { labels: ['Sep', 'Oct'], revenue: [910, 480], expenses: [590, 492] },
};

const clients: QueryClient[] = [];

afterEach(() => {
  mockFetch.mockReset();
  for (const qc of clients) qc.clear();
  clients.length = 0;
});

function renderDesk(ui: ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
  });
  clients.push(qc);
  return render(
    <QueryClientProvider client={qc}>
      <ShellContext.Provider value={{ inShell: true, wide: true, contentWidth: 1400 }}>
        {ui}
      </ShellContext.Provider>
    </QueryClientProvider>,
  );
}

describe('LiveLedger', () => {
  it('renders the approved LedgerDesk from the Go API and reconciles bank items', async () => {
    const afterBook: ApiLedgerPage = {
      ...INITIAL_PAGE,
      journal_count: 1249,
      bank_items: [{ ...INITIAL_PAGE.bank_items[0], booked: true }],
      entries: [
        ...INITIAL_PAGE.entries,
        {
          id: 'JRN-010249',
          date: '2026-10-31',
          description: 'Interest credited by Stanbic, Oct 31',
          source: 'Bank',
          status: 'Posted',
          created_by: 'Denis Okello',
          posted_by: 'Denis Okello',
          posted_at: '2026-10-31',
          lines: [
            { account: '1100', debit: 2_000_000, credit: 0 },
            { account: '4900', debit: 0, credit: 2_000_000 },
          ],
        },
      ],
    };

    mockFetch.mockImplementation(async (req: Request) => {
      if (req.url.endsWith('/api/v1/command/accounting/') && req.method === 'GET') {
        return jsonResponse(INITIAL_PAGE, 200);
      }
      if (req.url.endsWith('/api/v1/command/accounting/bank-reconciliation/book/') && req.method === 'POST') {
        return jsonResponse({ booked_count: 1, page: afterBook }, 201);
      }
      return jsonResponse({ detail: 'unexpected' }, 404);
    });

    await renderDesk(<LiveLedger />);

    expect(await screen.findByText('Corporate General Ledger')).toBeTruthy();
    expect(screen.getByText('Journal Entries (1,248)')).toBeTruthy();
    expect(screen.getByText('Partially Reconciled')).toBeTruthy();

    await fireEvent.press(screen.getByText('Reconcile Now'));
    expect(await screen.findByText('Book & Reconcile')).toBeTruthy();
    await fireEvent.press(screen.getByText('Book & Reconcile'));
    expect(await screen.findByText('Reconciled')).toBeTruthy();
  });
});
