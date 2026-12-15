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
  useUnreadCount: () => ({ data: 1 }),
}));
jest.mock('@/lib/toast', () => ({ toast: jest.fn() }));
jest.mock('@/lib/files/save-csv', () => ({ saveCsv: (name: string, csv: string) => mockSaveCsv(name, csv) }));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  usePathname: () => '/command/finance/forecast',
}));

// eslint-disable-next-line import/first -- load after mocks
import { LiveForecast } from './LiveForecast';
// eslint-disable-next-line import/first -- load after mocks
import type { ApiForecastPage } from './forecast-data';

const INITIAL_PAGE: ApiForecastPage = {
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
  },
  months: ['Nov 2026', 'Dec 2026'],
  plan: [
    { name: 'Subscriptions (Schools & Learners)', kind: 'revenue', values: [567_000_000, 601_000_000] },
    { name: 'Teacher Payouts (Independent)', kind: 'variable', values: [180_000_000, 192_000_000] },
    { name: 'Cloud, LiveKit & AI', kind: 'variable', values: [82_000_000, 85_000_000] },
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
  last_run: null,
  runs: [],
  periods: ['Nov 2026 – Dec 2026'],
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

describe('LiveForecast', () => {
  beforeEach(() => {
    mockFetch.mockReset();
    mockSaveCsv.mockClear();
  });

  it('renders ForecastDesk from the Go API, runs a forecast and exports CSV', async () => {
    const newRun = {
      id: 'FCT-2026-0001',
      scenario_key: 'base' as const,
      scenario_name: 'Base Case',
      revenue_factor: 1,
      fixed_factor: 1,
      collected_in_month: 0.8,
      revenue: 1_168_000_000,
      expenses: 1_309_000_000,
      surplus: -141_000_000,
      closing_cash: 5_274_600_000,
      runway_months: 6.7,
      by: 'Grace Nankya',
      at: 'Dec 14, 2026 08:45',
    };
    const afterRun: ApiForecastPage = { ...INITIAL_PAGE, last_run: newRun, runs: [newRun] };

    mockFetch.mockImplementation(async (req: Request) => {
      if (req.url.endsWith('/api/v1/command/forecast/') && req.method === 'GET') {
        return jsonResponse(INITIAL_PAGE, 200);
      }
      if (req.url.endsWith('/api/v1/command/forecast/runs/') && req.method === 'POST') {
        return jsonResponse({ run: newRun, page: afterRun }, 201);
      }
      return jsonResponse({ detail: 'unexpected' }, 404);
    });

    await renderDesk(<LiveForecast />);

    expect(await screen.findByText('Financial Forecasting & Treasury Planning')).toBeTruthy();
    expect(screen.getByText('Treasury & Liquidity Plan')).toBeTruthy();
    expect(screen.getByText('Scenarios (What-If)')).toBeTruthy();

    await fireEvent.press(screen.getByText('Run Forecast'));
    expect(await screen.findByText(/Last run Dec 14, 2026 08:45/)).toBeTruthy();

    await fireEvent.press(screen.getByText('Export'));
    expect(mockSaveCsv).toHaveBeenCalledWith('maple-forecast-2026-10-31.csv', expect.stringContaining('Subscriptions (Schools & Learners)'));
  });
});
