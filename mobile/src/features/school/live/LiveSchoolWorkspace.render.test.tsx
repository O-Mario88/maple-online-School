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
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => false },
  usePathname: () => '/admin/attendance',
}));

// eslint-disable-next-line import/first -- load after mocks
import { AttendanceDesk, AttendancePhone } from '@/features/school/admin/AttendanceViews';
// eslint-disable-next-line import/first -- load after mocks
import { AdmissionsDesk, AdmissionsPhone } from '@/features/school/admissions/AdmissionsViews';
// eslint-disable-next-line import/first -- load after mocks
import { OnboardingDesk, OnboardingPhone } from '@/features/school/onboarding/OnboardingViews';
// eslint-disable-next-line import/first -- load after mocks
import { SchoolProfileDesk, SchoolProfilePhone } from '@/features/school/profile/ProfileViews';
// eslint-disable-next-line import/first -- load after mocks
import { mock } from '@/mock';
// eslint-disable-next-line import/first -- load after mocks
import { LiveAdminWorkspace, LiveOnboardingWorkspace } from './LiveSchoolWorkspace';
// eslint-disable-next-line import/first -- load after mocks
import type { ApiSchoolWorkspaceResponse, SchoolWorkspaceModule } from './workspace-api';

function buildFixture(module: SchoolWorkspaceModule, exportKey: keyof typeof mock.schoolAdmin): ApiSchoolWorkspaceResponse {
  const sa = mock.schoolAdmin;
  return {
    institution_id: 1,
    module,
    me: {
      name: 'Dr. James Mukasa',
      role: 'School Administrator',
      avatar: '/api/v1/site/assets/school/sa-sarah.png',
      initial: 'J',
      notifications: 3,
    },
    shared: {
      ROLE_TONE: sa.ROLE_TONE,
      SUBJECT_TONE: sa.SUBJECT_TONE,
      campuses: sa.campuses,
      terms: sa.terms,
      years: sa.years,
      books: sa.books,
      admissionsHub: sa.admissionsHub,
      schoolGrowth: sa.schoolGrowth,
    },
    section: sa[exportKey] as unknown as Record<string, unknown>,
    live_records: [],
  };
}

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(
    <QueryClientProvider client={qc}>
      <ShellContext.Provider value={{ inShell: true, wide: true, contentWidth: 1400 }}>{ui}</ShellContext.Provider>
    </QueryClientProvider>,
  );
}

describe('LiveSchoolWorkspace', () => {
  beforeEach(() => {
    mockFetch.mockReset();
  });

  it('renders live AttendanceDesk from /api/v1/institutions/workspace/attendance/', async () => {
    const payload = buildFixture('attendance', 'attendance');
    mockFetch.mockResolvedValueOnce(new Response(JSON.stringify(payload), { status: 200 }));

    await wrap(<LiveAdminWorkspace module="attendance" propKey="attendance" desk={AttendanceDesk} phone={AttendancePhone} loadingLabel="Loading attendance" />);

    await waitFor(() => {
      expect(screen.getAllByText(/Attendance/i).length).toBeGreaterThan(0);
    });
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const req = mockFetch.mock.calls[0][0] as Request;
    expect(req.url).toBe('http://test-api/api/v1/institutions/workspace/attendance/');
  });

  it('renders live AdmissionsDesk from /api/v1/institutions/workspace/admissions/', async () => {
    const payload = buildFixture('admissions', 'admissionsHub');
    mockFetch.mockResolvedValueOnce(new Response(JSON.stringify(payload), { status: 200 }));

    await wrap(<LiveAdminWorkspace module="admissions" propKey="admissionsHub" desk={AdmissionsDesk} phone={AdmissionsPhone} loadingLabel="Loading admissions" />);

    await waitFor(() => {
      expect(screen.getAllByText(/Admissions/i).length).toBeGreaterThan(0);
    });
    const req = mockFetch.mock.calls[0][0] as Request;
    expect(req.url).toBe('http://test-api/api/v1/institutions/workspace/admissions/');
  });

  it('renders live SchoolProfileDesk and persists draft via PUT when Save Changes is pressed', async () => {
    const payload = buildFixture('profile', 'schoolProfile');
    mockFetch
      .mockResolvedValueOnce(new Response(JSON.stringify(payload), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(payload), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(payload), { status: 200 }));

    await wrap(<LiveAdminWorkspace module="profile" propKey="schoolProfile" desk={SchoolProfileDesk} phone={SchoolProfilePhone} loadingLabel="Loading profile" />);

    const saveBtn = await screen.findByText('Save Changes');
    await fireEvent.press(saveBtn);

    await waitFor(() => {
      expect(mockFetch.mock.calls.some(([r]) => (r as Request).method === 'PUT' && (r as Request).url.endsWith('/workspace/profile/'))).toBe(true);
    });
  });

  it('renders live OnboardingDesk from /api/v1/institutions/workspace/onboarding/ and saves step 1', async () => {
    const onboarding = mock.portal.school.onboarding;
    const payload: ApiSchoolWorkspaceResponse = {
      institution_id: 1,
      module: 'onboarding',
      me: {
        name: 'Dr. James Mukasa',
        role: 'School Administrator',
        avatar: '/api/v1/site/assets/school/sa-sarah.png',
        initial: 'J',
        notifications: 0,
      },
      shared: {},
      section: onboarding as unknown as Record<string, unknown>,
      live_records: [],
    };
    mockFetch
      .mockResolvedValueOnce(new Response(JSON.stringify(payload), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(payload), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(payload), { status: 200 }));

    await wrap(<LiveOnboardingWorkspace desk={OnboardingDesk} phone={OnboardingPhone} plan="standard" />);

    const saveBtn = await screen.findByText('Save & Continue');
    await fireEvent.press(saveBtn);

    await waitFor(() => {
      expect(mockFetch.mock.calls.some(([r]) => (r as Request).method === 'PUT' && (r as Request).url.endsWith('/workspace/onboarding/'))).toBe(true);
    });
  });
});
