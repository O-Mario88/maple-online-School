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
  usePathname: () => '/command/finance/reports',
}));

// eslint-disable-next-line import/first -- load after mocks
import { LiveReports } from './LiveReports';
// eslint-disable-next-line import/first -- load after mocks
import type { ApiReportsPage } from './reports-data';

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response;
}

const INITIAL_PAGE: ApiReportsPage = {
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
  },
  prior_year: { '4000': 400_000_000, '6000': 200_000_000 },
  cash_flow_ytd: { operating: 3_420_000_000, investing: -1_240_000_000, financing: -320_000_000 },
  periods: ['Jan 1 – Oct 31, 2026 (YTD)', 'Oct 1 – Oct 31, 2026'],
  generated: [],
  checksum: 'deadbeef',
  entries_count: 1,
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

describe('LiveReports', () => {
  it('renders the approved ReportsDesk from the Go API and persists a generated P&L report', async () => {
    const newReport = {
      id: 'RPT-2026-0041',
      kind: 'Profit & Loss' as const,
      period: 'Jan 1 – Oct 31, 2026 (YTD)',
      format: 'PDF (signed)',
      by: 'Denis Okello',
      at: 'Dec 14, 2026 08:20',
      entries: 1,
      checksum: 'deadbeef',
      headline: 480_000_000,
    };
    const afterGenerate: ApiReportsPage = { ...INITIAL_PAGE, generated: [newReport] };

    mockFetch.mockImplementation(async (req: Request) => {
      if (req.url.endsWith('/api/v1/command/reports/') && req.method === 'GET') {
        return jsonResponse(INITIAL_PAGE, 200);
      }
      if (req.url.endsWith('/api/v1/command/reports/') && req.method === 'POST') {
        return jsonResponse({ report: newReport, page: afterGenerate }, 201);
      }
      return jsonResponse({ detail: 'unexpected' }, 404);
    });

    await renderDesk(<LiveReports />);

    expect(await screen.findByText('Platform Financial Reports')).toBeTruthy();
    expect(screen.getByText('Profit and Loss Statement (YTD)')).toBeTruthy();

    await fireEvent.press(screen.getByText('Generate Report'));
    expect(await screen.findByText('Generate report')).toBeTruthy();
    const generateButtons = screen.getAllByText('Generate');
    await fireEvent.press(generateButtons[generateButtons.length - 1]);
    expect(await screen.findByText('RPT-2026-0041 • Profit & Loss • Jan 1 – Oct 31, 2026 (YTD)')).toBeTruthy();
  });
});
