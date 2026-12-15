import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';

import { ShellContext } from '@/components/ui/screen';

const mockFetch = jest.fn();

jest.mock('@/lib/api/client', () => ({
  API_URL: 'http://test-api',
  session: { fetch: (...args: unknown[]) => mockFetch(...args) },
}));
jest.mock('@/lib/auth/auth-context', () => ({
  useMe: () => ({ data: { full_name: 'Mary N.', role: 'admin' } }),
}));
jest.mock('@/lib/inbox/queries', () => ({
  useUnreadCount: () => ({ data: 12 }),
}));
jest.mock('@/lib/toast', () => ({ toast: jest.fn() }));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  usePathname: () => '/command/overview',
}));

// eslint-disable-next-line import/first -- load after mocks
import { LiveOverview } from './LiveOverview';
// eslint-disable-next-line import/first -- load after mocks
import type { ApiOverviewPage } from './overview-data';

const SAMPLE_PAGE: ApiOverviewPage = {
  north_star: [
    { label: 'Zero-Signup Conversion', value: '42.8%', delta: '12%', from: 'From 38.2%', icon: 'userPlus', tone: 'blue' },
    { label: 'Monthly Active Students', value: '15,842', delta: '19%', from: 'From 13,287', icon: 'star', tone: 'orange' },
  ],
  signups: {
    visited: 152_890,
    started: 65_420,
    completed: 28_032,
    visitors: [3400, 3500],
    started_daily: [1500, 1600],
    completed_daily: [620, 680],
    conversion: [34.2, 35.1],
    windows: ['Last 30 Days', 'Last 7 Days'],
  },
  cohorts: [
    { cohort: 'Oct 1 – 7', size: 3842, d1: 79, d7: 66, d30: 51 },
    { cohort: 'Oct 29 – 31', size: 1286, d1: 72, d7: 58, d30: null },
  ],
  cohort_windows: ['Signups from Oct 2026'],
  live: {
    in_progress: 1248,
    teaching: 892,
    upcoming: 320,
    ended: 36,
    classes: [{ title: 'P5 Mathematics', teacher: 'Mary N.', students: 24, progress: 0.55, photo: '/api/v1/site/assets/overview/livehub-tutor-1.png' }],
  },
  regions: [{ country: 'Uganda', code: 'UG', users: 8942, growth: '+32%' }],
  gmv: { total: 185_600_000, delta: '23%', months: ['May', 'Jun'], tuition: [34, 41], resources: [16, 18], other: [8, 9], windows: ['Last 6 Months'] },
  activity: [{ title: 'New school registration', body: 'Green Valley Academy (Kenya)', when: '2 minutes ago', icon: 'building', tone: 'green' }],
  updated: '2 minutes ago',
  periods: ['This Month'],
  ranges: ['Oct 1, 2026 – Oct 31, 2026'],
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

describe('LiveOverview', () => {
  beforeEach(() => {
    mockFetch.mockReset();
  });

  it('renders the approved OverviewDesk from the Go API', async () => {
    mockFetch.mockImplementation(async (req: Request) => {
      if (req.url.endsWith('/api/v1/command/overview/') && req.method === 'GET') {
        return jsonResponse(SAMPLE_PAGE, 200);
      }
      return jsonResponse({ detail: 'unexpected' }, 404);
    });

    await renderDesk(<LiveOverview />);

    expect(await screen.findByText('Executive Overview')).toBeTruthy();
    expect(screen.getByText('North-Star Metrics')).toBeTruthy();
    expect(screen.getAllByText('42.8%').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Oct 1 – 7')).toBeTruthy();
    expect(screen.getByText('P5 Mathematics')).toBeTruthy();
    expect(screen.getByText('Uganda')).toBeTruthy();
    expect(screen.getByText('New school registration')).toBeTruthy();
  });
});
