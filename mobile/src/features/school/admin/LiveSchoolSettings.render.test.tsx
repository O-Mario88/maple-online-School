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
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  usePathname: () => '/admin/settings',
}));

// eslint-disable-next-line import/first -- load after mocks
import { LiveSchoolSettings } from './LiveSchoolSettings';
// eslint-disable-next-line import/first -- load after mocks
import type { ApiSchoolSettingsResponse } from './settings-data';

const mockPayload: ApiSchoolSettingsResponse = {
  institution_id: 1,
  me: {
    name: 'Dr. James Mukasa',
    role: 'School Administrator',
    avatar: '/api/v1/site/assets/school/pp-mary.png',
    initial: 'J',
    notifications: 3,
  },
  roles: ['Bursar', 'Principal', 'Deputy Head (DOS)', 'Teacher'],
  permission_areas: ['Academic', 'Finance'],
  users: [
    {
      id: 1,
      n: 1,
      name: 'Mary Namaganda',
      email: 'mary@mapleschool.ac.ug',
      role: 'Principal',
      status: 'Active',
      last: 'Today, 10:24 AM',
      avatar: '/api/v1/site/assets/school/pp-mary.png',
    },
  ],
  permissions: {
    Bursar: {
      Academic: [{ label: 'View timetables', allowed: true }],
      Finance: [{ label: 'Manage fee structures', allowed: true }],
    },
  },
  plan: {
    name: 'Maple Growth',
    until: 'Renews Dec 10, 2026',
    price: 'UGX 3,500,000 / term',
    students: 486,
    limit: 700,
    features: ['Up to 700 learners (486 used)'],
    next: 'Dec 10, 2026',
    amount: 'UGX 3,500,000',
    method: 'MTN Mobile Money (****3456)',
  },
  profile: {
    school_name: 'Kampala Hill School',
    curriculum_label: 'UNEB (Uganda National Curriculum)',
    address: 'Plot 12, Kampala Road, Kampala',
    time_zone: 'East Africa Time (UTC+3)',
    languages: 'English, Luganda',
    data_retention: '7 years (Uganda Data Protection Act)',
    payment_method: 'MTN Mobile Money (****3456)',
  },
  log: [
    { id: 1, n: 1, when: 'Oct 18, 10:24 AM', user: 'Mary N.', action: 'Updated student record', detail: 'Daniel Okello (P4A)', ip: '41.220.15.8' },
  ],
  total_users_offset: 18,
  pending_offset: 3,
};

function renderLive() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(
    <QueryClientProvider client={qc}>
      <ShellContext.Provider value={{ inShell: true, wide: true, contentWidth: 1400 }}>
        <LiveSchoolSettings />
      </ShellContext.Provider>
    </QueryClientProvider>,
  );
}

describe('LiveSchoolSettings', () => {
  beforeEach(() => {
    mockFetch.mockReset();
  });

  it('renders approved SettingsDesk from Go API and invites a new staff member', async () => {
    const calls: { url: string; method: string }[] = [];
    mockFetch.mockImplementation(async (req: Request) => {
      calls.push({ url: req.url, method: req.method });
      if (req.method === 'POST' && req.url.includes('/api/v1/institutions/settings/users/')) {
        return {
          ok: true,
          status: 201,
          json: async () => ({
            id: 42,
            n: 2,
            name: 'Peter Kato',
            email: 'peter@mapleschool.ac.ug',
            role: 'Teacher',
            status: 'Pending',
            last: 'Invited today',
            avatar: '',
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

    expect(await screen.findByText('Mary Namaganda')).toBeTruthy();
    expect(screen.getByText('Tenant Activity Log')).toBeTruthy();
    expect(screen.getByText('Manage fee structures')).toBeTruthy();

    await fireEvent.press(screen.getByText('Add User'));
    expect(await screen.findByText('Invite Staff Member')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Staff full name'), 'Peter Kato');
    await fireEvent.changeText(screen.getByLabelText('Staff email'), 'peter@mapleschool.ac.ug');
    await fireEvent.press(screen.getByText('Send Invite'));

    await waitFor(() => {
      expect(calls.some((c) => c.method === 'POST' && c.url.includes('/api/v1/institutions/settings/users/'))).toBe(true);
    });
  });
});
