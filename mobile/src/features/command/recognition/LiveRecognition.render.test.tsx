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
  useMe: () => ({ data: { full_name: 'Admin User', role: 'admin' } }),
}));
jest.mock('@/lib/inbox/queries', () => ({
  useUnreadCount: () => ({ data: 0 }),
}));
jest.mock('@/lib/toast', () => ({ toast: jest.fn() }));
jest.mock('@/lib/files/save-csv', () => ({ saveCsv: jest.fn(() => Promise.resolve()) }));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  usePathname: () => '/command/finance/revenue-recognition',
}));

// eslint-disable-next-line import/first -- load after mocks
import { LiveRecognition } from './LiveRecognition';
// eslint-disable-next-line import/first -- load after mocks
import type { ApiRecognitionPage } from './recognition-data';

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response;
}

const INITIAL_PAGE: ApiRecognitionPage = {
  today: '2026-10-31',
  items: [
    {
      id: 'SUB-2026-0143',
      customer: 'Hope Valley Schools',
      ref: 'SCH-00184',
      type: 'Subscription',
      total: 420_000_000,
      cash: 420_000_000,
      method: 'straight',
      start: '2026-05-01',
      periods: 12,
    },
  ],
  rules: {
    subscriptions: 'Straight-line over contract',
    courses: 'Over access period',
    commissions: 'At service delivery',
  },
  totals: {
    cash: 5_918_700_000,
    earned: 4_386_750_000,
    deferred: 1_475_650_000,
    month: 482_600_000,
    adjustments: 56_300_000,
    records: 2864,
  },
  position: {
    opening: 1_320_400_000,
    prepayments: 2_186_000_000,
    recognized: 1_982_750_000,
    cancellations: 48_000_000,
  },
  trend: {
    labels: ['Sep', 'Oct'],
    cash: [500, 560],
    earned: [450, 480],
    deferred: [115, 120],
  },
  upcoming: [{ date: 'Nov 1, 2026', amount: 482_600_000 }],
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

describe('LiveRecognition', () => {
  it('renders the approved RecognitionDesk from the Go API and saves recognition rules', async () => {
    let putCalled = false;
    mockFetch.mockImplementation(async (req: Request) => {
      if (req.url.endsWith('/api/v1/command/revenue-recognition/') && req.method === 'GET') {
        return jsonResponse(INITIAL_PAGE, 200);
      }
      if (req.url.endsWith('/api/v1/command/revenue-recognition/rules/') && req.method === 'PUT') {
        putCalled = true;
        return jsonResponse({ changed: 0, rules: INITIAL_PAGE.rules, page: INITIAL_PAGE }, 200);
      }
      return jsonResponse({ detail: 'unexpected' }, 404);
    });

    await renderDesk(<LiveRecognition />);

    expect(await screen.findByText('Revenue Recognition & Deferred Revenue')).toBeTruthy();
    expect(screen.getByText('Hope Valley Schools')).toBeTruthy();
    expect(screen.getByText('Revenue Recognition Schedule (2,864)')).toBeTruthy();

    await fireEvent.press(screen.getByText('Recognition Rules'));
    expect(await screen.findByText('Save Rules')).toBeTruthy();
    await fireEvent.press(screen.getByText('Save Rules'));
    expect(putCalled).toBe(true);
  });
});
