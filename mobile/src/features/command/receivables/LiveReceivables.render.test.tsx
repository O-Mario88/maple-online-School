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
  usePathname: () => '/command/finance/receivables',
}));

// eslint-disable-next-line import/first -- load after mocks
import { LiveReceivables } from './LiveReceivables';
// eslint-disable-next-line import/first -- load after mocks
import type { ApiReceivablesPage } from './receivables-data';

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response;
}

const INITIAL_PAGE: ApiReceivablesPage = {
  today: '2026-10-31',
  receivables: [
    {
      id: 'CON-2026-0143',
      institution: 'Hope Valley Schools',
      plan: 'Enterprise Plus',
      contract_value: 420_000_000,
      invoiced: 140_000_000,
      paid: 44_000_000,
      oldest_due: '2026-07-20',
    },
  ],
  commitments: [{ id: 'C1', receivable: 'CON-2026-0143', amount: 96_000_000, due: '2026-11-10' }],
  totals: {
    total: 1_856_400_000,
    current: 1_124_600_000,
    days_31_60: 312_000_000,
    days_61_90: 210_800_000,
    over_90: 209_000_000,
    contracts: 142,
    active_value_ugx: 8_760_000_000,
  },
  trend: {
    labels: ['Sep', 'Oct'],
    balance: [1.78, 1.86],
    collections: [1.56, 1.72],
  },
  activity: [{ text: 'Reminder sent: UGX 96,000,000 – Hope Valley Schools', when: 'Yesterday, 4:30 PM' }],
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

describe('LiveReceivables', () => {
  it('renders the approved ReceivablesDesk from the Go API and logs a live follow-up', async () => {
    const afterFollowUp: ApiReceivablesPage = {
      ...INITIAL_PAGE,
      activity: [{ text: 'Follow-up call logged: Hope Valley Schools', when: 'Just now' }, ...INITIAL_PAGE.activity],
    };

    mockFetch.mockImplementation(async (req: Request) => {
      if (req.url.endsWith('/api/v1/command/receivables/') && req.method === 'GET') {
        return jsonResponse(INITIAL_PAGE, 200);
      }
      if (req.url.endsWith('/api/v1/command/receivables/CON-2026-0143/followups/') && req.method === 'POST') {
        return jsonResponse({ page: afterFollowUp }, 200);
      }
      return jsonResponse({ detail: 'unexpected' }, 404);
    });

    await renderDesk(<LiveReceivables />);

    expect(await screen.findByText('Enterprise Accounts Receivable')).toBeTruthy();
    expect(screen.getAllByText('Hope Valley Schools').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Institutional Receivables (142)')).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('Follow Up: Hope Valley Schools'));
    expect(await screen.findByText('Follow-up call logged: Hope Valley Schools')).toBeTruthy();
  });
});
