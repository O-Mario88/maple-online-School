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
  useUnreadCount: () => ({ data: 2 }),
}));
jest.mock('@/lib/toast', () => ({ toast: jest.fn() }));
jest.mock('@/lib/files/save-csv', () => ({ saveCsv: (name: string, csv: string) => mockSaveCsv(name, csv) }));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  usePathname: () => '/command/finance/revenue',
}));

// eslint-disable-next-line import/first -- load after mocks
import { LiveRevenue } from './LiveRevenue';
// eslint-disable-next-line import/first -- load after mocks
import type { ApiRevenuePage } from './revenue-data';

const INITIAL_PAGE: ApiRevenuePage = {
  batches: [
    { n: 1, id: 'ST-20261031-001', provider: 'Stripe', date: 'Oct 31, 2026', txns: 2348, gross: 485_200_000, fees: 14_556_000, escrow: 346_220_000, maple: 124_424_000, status: 'Settled' },
    { n: 7, id: 'PAY-20261025-001', provider: 'Paystack', date: 'Oct 25, 2026', txns: 1342, gross: 278_450_000, fees: 8_353_500, escrow: 200_484_000, maple: 69_612_500, status: 'Settling' },
  ],
  october: { gross: 2_482_150_000, fees: 74_463_000, escrow: 1_794_980_000, commission_rate: 24.7, marketplace_txns: 24_216, byos_txns: 616 },
  deltas: { gmv_pct: 28, net_pct: 32, escrow_pct: 24, txns_pct: 27 },
  breakdown: { months: ['May', 'Jun'], escrow: [0.52, 0.6], maple: [0.2, 0.22], fees: [0.09, 0.1], byos: [0.06, 0.06] },
  market_vs_byos: { months: ['May', 'Jun'], market: [0.85, 0.82], byos: [0.06, 0.06], commission: [41, 46] },
  methods: [
    { label: 'Mobile Money (MoMo)', pct: 42, color_key: 'blue' },
    { label: 'Card Payments (Stripe)', pct: 28, color_key: 'green' },
  ],
  revenue_tabs: ['Settlement Batches', 'Escrow & Teacher Liabilities', 'Maple Revenue Ledger', 'Teacher Payouts', 'Platform Fees', 'Transactions'],
  ranges: ['Oct 1 – Oct 31, 2026'],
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

describe('LiveRevenue', () => {
  beforeEach(() => {
    mockFetch.mockReset();
    mockSaveCsv.mockClear();
  });

  it('renders RevenueDesk from the Go API, reconciles the latest settling batch and exports CSV', async () => {
    const settledBatch = { ...INITIAL_PAGE.batches[1], status: 'Settled' as const };
    const afterReconcile: ApiRevenuePage = {
      ...INITIAL_PAGE,
      batches: [INITIAL_PAGE.batches[0], settledBatch],
    };

    mockFetch.mockImplementation(async (req: Request) => {
      if (req.url.endsWith('/api/v1/command/revenue/') && req.method === 'GET') {
        return jsonResponse(INITIAL_PAGE, 200);
      }
      if (req.url.endsWith('/api/v1/command/revenue/reconcile-latest/') && req.method === 'POST') {
        return jsonResponse({ reconciled: true, batch: settledBatch, balanced: true, diff: 0, page: afterReconcile }, 200);
      }
      return jsonResponse({ detail: 'unexpected' }, 404);
    });

    await renderDesk(<LiveRevenue />);

    expect(await screen.findByText('Platform Revenue, Escrow & Commission Ledger')).toBeTruthy();
    expect(screen.getByText('ST-20261031-001')).toBeTruthy();
    expect(screen.getByText('1 settling, 0 mismatched batches.')).toBeTruthy();

    await fireEvent.press(screen.getByText('Reconcile Latest Batch'));
    expect(await screen.findAllByText('Settled')).toHaveLength(2);

    await fireEvent.press(screen.getByText('Export Ledger (CSV)'));
    expect(mockSaveCsv).toHaveBeenCalledWith('maple-revenue-ledger.csv', expect.stringContaining('ST-20261031-001,Stripe'));
  });
});
