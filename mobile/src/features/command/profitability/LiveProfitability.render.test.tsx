import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';

import { ShellContext } from '@/components/ui/screen';

const mockFetch = jest.fn();
const mockSaveCsv = jest.fn<Promise<void>, [string, string]>(() => Promise.resolve());

jest.mock('@/lib/api/client', () => ({
  API_URL: 'http://test-api',
  session: { fetch: (...args: unknown[]) => mockFetch(...args) },
}));
jest.mock('@/lib/auth/auth-context', () => ({
  useMe: () => ({ data: { full_name: 'Grace Nankya', role: 'admin' } }),
}));
jest.mock('@/lib/inbox/queries', () => ({
  useUnreadCount: () => ({ data: 3 }),
}));
jest.mock('@/lib/toast', () => ({ toast: jest.fn() }));
jest.mock('@/lib/files/save-csv', () => ({ saveCsv: (name: string, csv: string) => mockSaveCsv(name, csv) }));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  usePathname: () => '/command/finance/profitability',
}));

// eslint-disable-next-line import/first -- load after mocks
import { LiveProfitability } from './LiveProfitability';
// eslint-disable-next-line import/first -- load after mocks
import type { ApiProfitabilityPage } from './profitability-data';

const INITIAL_PAGE: ApiProfitabilityPage = {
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
      { code: '5200', name: 'Payment Fees', type: 'Expense', sub: 'Cost of Sales', status: 'Active' },
      { code: '6200', name: 'Cloud & Infrastructure', type: 'Expense', sub: 'Operating', status: 'Active' },
      { code: '6210', name: 'AI & Direct Tools', type: 'Expense', sub: 'Operating', status: 'Active' },
      { code: '6300', name: 'Marketing & Growth', type: 'Expense', sub: 'Operating', status: 'Active' },
      { code: '6000', name: 'Salaries & Benefits', type: 'Expense', sub: 'Operating', status: 'Active' },
    ],
    entries: [
      {
        id: 'JE-2026-0001',
        date: '2026-10-01',
        description: 'YTD Revenue and Costs',
        source: 'Manual',
        status: 'Posted',
        created_by: 'Grace',
        lines: [
          { account: '4000', debit: 0, credit: 9_480_000_000 },
          { account: '5100', debit: 2_980_000_000, credit: 0 },
          { account: '5200', debit: 210_000_000, credit: 0 },
          { account: '6200', debit: 606_400_000, credit: 0 },
          { account: '6210', debit: 180_000_000, credit: 0 },
          { account: '6300', debit: 148_000_000, credit: 0 },
          { account: '6000', debit: 2_500_000_000, credit: 0 },
        ],
      },
    ],
    periods: [{ name: 'Oct 2026', start: '2026-10-01', end: '2026-10-31', status: 'Open' }],
    bank: { account: 'Stanbic Bank (UG)', code: '1100', statement: 5_920_400_000, income: '4900', charges: '6800' },
    bank_items: [],
    income_trend: { labels: [], revenue: [], expenses: [] },
  },
  learners: { paying: 221_000, new_ytd: 64_000, monthly_churn: 0.032, months: 10 },
  dimensions: {
    'By Region': [
      { name: 'Uganda', revenue: 34.2, direct: 36, learners: 38 },
      { name: 'Kenya', revenue: 21.9, direct: 22.5, learners: 20 },
      { name: 'Rest of Africa', revenue: 17.1, direct: 18, learners: 19 },
      { name: 'Global (Other)', revenue: 26.8, direct: 23.5, learners: 23 },
    ],
    'By Curriculum': [
      { name: 'UNEB (Uganda)', revenue: 38.4, direct: 36, learners: 40 },
      { name: 'IGCSE', revenue: 61.6, direct: 64, learners: 60 },
    ],
    'By Subscription Plan': [
      { name: 'Standard (Classes + Support)', revenue: 55, direct: 54, learners: 60 },
      { name: 'Premium (Live + AI + Assess.)', revenue: 45, direct: 46, learners: 40 },
    ],
    'By Channel': [
      { name: 'Direct (Web & App)', revenue: 70, direct: 68, learners: 72 },
      { name: 'School Partnerships', revenue: 30, direct: 32, learners: 28 },
    ],
  },
  cost_split: [
    {
      account: '6200',
      parts: [
        { name: 'Cloud & Infrastructure', amount: 290_000_000, icon: 'cloud' },
        { name: 'LiveKit (Live Classes)', amount: 196_400_000, icon: 'video' },
        { name: 'Storage & CDN', amount: 120_000_000, icon: 'database' },
      ],
    },
    { account: '6210', parts: [{ name: 'AI Usage (LLM, Grading)', amount: 180_000_000, icon: 'sparkle' }] },
    { account: '5200', parts: [{ name: 'Payment & Transaction Fees', amount: 210_000_000, icon: 'wallet' }] },
    { account: '5100', parts: [{ name: 'Teacher Payouts', amount: 2_980_000_000, icon: 'people' }] },
  ],
  courses: [{ name: 'Mathematics (UNEB)', learners: 36_500, revenue: 1_036_000_000, direct_ratio: 0.36 }],
  profit_trend: { labels: ['Jan', 'Feb'], revenue: [815, 845], direct: [345, 355] },
  periods: ['Jan 1 – Oct 31, 2026 (YTD)'],
  summary: {
    revenue: 9_480_000_000,
    direct: 3_976_400_000,
    acquisition: 148_000_000,
    overhead: 2_500_000_000,
    gross_profit: 5_503_600_000,
    contribution: 5_355_600_000,
    operating_profit: 2_855_600_000,
    split_ties_to_ledger: true,
  },
};

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response;
}

async function renderDesk(ui: ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(
    <QueryClientProvider client={qc}>
      <ShellContext.Provider value={{ inShell: true, wide: true, contentWidth: 1400 }}>{ui}</ShellContext.Provider>
    </QueryClientProvider>,
  );
}

describe('LiveProfitability', () => {
  beforeEach(() => {
    mockFetch.mockReset();
    mockSaveCsv.mockClear();
  });

  it('renders ProfitabilityDesk from the Go API, switches dimensions and exports CSV', async () => {
    mockFetch.mockImplementation(async (req: Request) => {
      if (req.url.endsWith('/api/v1/command/profitability/') && req.method === 'GET') {
        return jsonResponse(INITIAL_PAGE, 200);
      }
      return jsonResponse({ detail: 'unexpected' }, 404);
    });

    await renderDesk(<LiveProfitability />);

    expect(await screen.findByText('Profitability by Dimension')).toBeTruthy();
    expect(screen.getByText('Uganda')).toBeTruthy();
    expect(screen.getByText('Total Direct Costs (ties to ledger)')).toBeTruthy();
    expect(screen.getByText('Mathematics (UNEB)')).toBeTruthy();

    await fireEvent.press(screen.getByText('Channel'));
    expect(await screen.findByText('Direct (Web & App)')).toBeTruthy();

    await fireEvent.press(screen.getByText('Export'));
    expect(mockSaveCsv).toHaveBeenCalledWith('maple-profitability-2026-10-31.csv', expect.stringContaining('By Region,Uganda'));
  });
});
