import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { ShellContext } from '@/components/ui/screen';

const mockFetch = jest.fn();

jest.mock('@/lib/api/client', () => ({
  API_URL: 'http://test-api',
  session: { fetch: (...args: unknown[]) => mockFetch(...args) },
}));
jest.mock('@/lib/auth/auth-context', () => ({
  useMe: () => ({ data: { full_name: 'Dr. James Mukasa', role: 'institution' } }),
}));
jest.mock('@/lib/access/use-role', () => ({ useCanOpen: () => () => true }));
jest.mock('@/lib/toast', () => ({ toast: jest.fn() }));
jest.mock('@/lib/files/save-csv', () => ({ saveCsv: jest.fn(async () => {}) }));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  usePathname: () => '/admin/rosters',
}));

// eslint-disable-next-line import/first -- load after mocks
import { LiveSchoolRosters } from './LiveSchoolRosters';
// eslint-disable-next-line import/first -- load after mocks
import type { ApiSchoolRostersResponse } from './rosters-data';

const mockPayload: ApiSchoolRostersResponse = {
  institution_id: 1,
  me: {
    name: 'Dr. James Mukasa',
    role: 'School Administrator',
    avatar: '/api/v1/site/assets/school/pp-mary.png',
    initial: 'J',
    notifications: 3,
  },
  audience: 'Students',
  file: { name: 'Primary 4 Students.csv', size: '12,450 KB', rows: 320 },
  mapping: [
    ['First Name', 'First Name'],
    ['Last Name', 'Last Name'],
  ],
  summary: { total: 320, ready: 280, review: 32, duplicates: 8, missing: 0 },
  rows: [
    { id: 10, n: 1, first: 'Daniel', last: 'Okello', cls: 'P4A', dob: '2015-03-12', gender: 'Male', phone: '+256 772 123 456', email: 'daniel@gmail.com', status: 'Ready' },
  ],
  recent: [{ id: 1, name: 'Primary 4 Students.csv', when: 'Today, 10:24 AM', status: 'Completed', detail: '120 records' }],
};

function renderLive() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(
    <QueryClientProvider client={qc}>
      <ShellContext.Provider value={{ inShell: true, wide: true, contentWidth: 1400 }}>
        <LiveSchoolRosters />
      </ShellContext.Provider>
    </QueryClientProvider>,
  );
}

describe('LiveSchoolRosters', () => {
  beforeEach(() => {
    mockFetch.mockReset();
  });

  it('renders approved RosterDesk from Go API and adds an individual record', async () => {
    const calls: { url: string; method: string }[] = [];
    mockFetch.mockImplementation(async (req: Request) => {
      calls.push({ url: req.url, method: req.method });
      if (req.method === 'POST' && req.url.includes('/api/v1/institutions/rosters/rows/')) {
        return {
          ok: true,
          status: 201,
          json: async () => ({
            id: 99,
            n: 2,
            first: 'Amina',
            last: 'Nambi',
            cls: 'P4A',
            dob: '2015-01-01',
            gender: 'Female',
            phone: '+256 772 111 222',
            email: 'amina@gmail.com',
            status: 'Ready',
          }),
        } as Response;
      }
      return {
        ok: true,
        status: 200,
        json: async () => mockPayload,
      } as Response;
    });

    await renderLive();

    expect(await screen.findByText('Primary 4 Students.csv')).toBeTruthy();
    expect(screen.getByText('Daniel')).toBeTruthy();

    await fireEvent.press(screen.getByText('Add Individual'));
    expect(await screen.findByText('Add Individual Student')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('First name'), 'Amina');
    await fireEvent.changeText(screen.getByLabelText('Last name'), 'Nambi');
    await fireEvent.press(screen.getByText('Add to Roster'));

    await waitFor(() => {
      expect(calls.some((c) => c.method === 'POST' && c.url.includes('/api/v1/institutions/rosters/rows/'))).toBe(true);
    });
  });
});
