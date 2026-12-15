import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react-native';

import { ShellContext } from '@/components/ui/screen';

const mockFetch = jest.fn();

jest.mock('@/lib/api/client', () => ({
  API_URL: 'http://test-api',
  session: { fetch: (...args: unknown[]) => mockFetch(...args) },
}));
jest.mock('@/lib/auth/auth-context', () => ({
  useMe: () => ({ data: { full_name: 'Ms. Sarah Kimani', role: 'teacher' } }),
}));
jest.mock('@/lib/school/queries', () => ({
  useClasses: () => ({ data: [] }),
}));
jest.mock('@/lib/switcher-context', () => ({
  useSwitcher: () => ({ open: jest.fn() }),
}));
jest.mock('@/lib/toast', () => ({ toast: jest.fn() }));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), navigate: jest.fn() },
  usePathname: () => '/teach/attendance',
}));

// eslint-disable-next-line import/first -- load after mocks
import { ATTENDANCE_REF_WIDTH, AttendanceDesk, AttendancePhone } from '@/features/teacher/attendance/AttendanceViews';
// eslint-disable-next-line import/first -- load after mocks
import { HOST_REF_WIDTH, HostDesk, HostPhone } from '@/features/teacher/host/HostViews';
// eslint-disable-next-line import/first -- load after mocks
import { STUDIO_REF_WIDTH, StudioDesk, StudioPhone } from '@/features/teacher/studio/StudioViews';
// eslint-disable-next-line import/first -- load after mocks
import { VERIFICATION_REF_WIDTH, VerificationDesk, VerificationPhone } from '@/features/teacher/verification/VerificationViews';
// eslint-disable-next-line import/first -- load after mocks
import { mock } from '@/mock';
// eslint-disable-next-line import/first -- load after mocks
import { LiveTeacherHostWorkspace, LiveTeacherWorkspace } from './LiveTeacherWorkspace';
// eslint-disable-next-line import/first -- load after mocks
import type { ApiTeacherWorkspaceResponse, TeacherWorkspaceModule } from './teacher-workspace-api';

function buildTeacherFixture(module: TeacherWorkspaceModule, section: unknown): ApiTeacherWorkspaceResponse {
  return {
    teacher_id: 5,
    module,
    me: {
      name: 'Ms. Sarah Kimani',
      avatar: '/api/v1/site/assets/teacher/tutor-sarah.png',
      notifications: 3,
      mode: 'Teacher Mode',
    },
    section: section as Record<string, unknown>,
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

describe('LiveTeacherWorkspace', () => {
  beforeEach(() => {
    mockFetch.mockReset();
  });

  it('renders live AttendanceDesk from /api/v1/teacher/workspace/attendance/', async () => {
    const payload = buildTeacherFixture('attendance', mock.teacher.attendanceRegister);
    mockFetch.mockResolvedValueOnce(new Response(JSON.stringify(payload), { status: 200 }));

    await wrap(
      <LiveTeacherWorkspace
        module="attendance"
        refWidth={ATTENDANCE_REF_WIDTH}
        loadingLabel="Loading attendance"
        renderDesk={(r, me) => <AttendanceDesk r={r as typeof mock.teacher.attendanceRegister} me={me} />}
        renderPhone={(r, me) => <AttendancePhone r={r as typeof mock.teacher.attendanceRegister} me={me} />}
      />,
    );

    await waitFor(() => {
      expect(screen.getAllByText(/Attendance/i).length).toBeGreaterThan(0);
    });
    expect((mockFetch.mock.calls[0][0] as Request).url).toBe('http://test-api/api/v1/teacher/workspace/attendance/');
  });

  it('renders live HostDesk from /api/v1/teacher/workspace/host/', async () => {
    const payload = buildTeacherFixture('host', mock.teacher.teacherHost);
    mockFetch.mockResolvedValueOnce(new Response(JSON.stringify(payload), { status: 200 }));

    await wrap(<LiveTeacherHostWorkspace refWidth={HOST_REF_WIDTH} bg="#EEF4FF" desk={HostDesk} phone={HostPhone} />);

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });
    expect((mockFetch.mock.calls[0][0] as Request).url).toBe('http://test-api/api/v1/teacher/workspace/host/');
  });

  it('renders live StudioDesk and VerificationDesk from their workspace endpoints', async () => {
    mockFetch.mockResolvedValueOnce(new Response(JSON.stringify(buildTeacherFixture('studio', mock.teacher.studioNew)), { status: 200 }));

    await wrap(
      <LiveTeacherWorkspace
        module="studio"
        refWidth={STUDIO_REF_WIDTH}
        loadingLabel="Loading studio"
        renderDesk={(s, me) => <StudioDesk s={s as typeof mock.teacher.studioNew} me={me} />}
        renderPhone={(s, me) => <StudioPhone s={s as typeof mock.teacher.studioNew} me={me} />}
      />,
    );

    await waitFor(() => {
      expect((mockFetch.mock.calls[0][0] as Request).url).toBe('http://test-api/api/v1/teacher/workspace/studio/');
    });

    mockFetch.mockResolvedValueOnce(new Response(JSON.stringify(buildTeacherFixture('verification', mock.teacher.verificationKyc)), { status: 200 }));
    await wrap(
      <LiveTeacherWorkspace
        module="verification"
        refWidth={VERIFICATION_REF_WIDTH}
        loadingLabel="Loading verification"
        renderDesk={(v, me) => <VerificationDesk v={v as typeof mock.teacher.verificationKyc} me={me} />}
        renderPhone={(v, me) => <VerificationPhone v={v as typeof mock.teacher.verificationKyc} me={me} />}
      />,
    );

    await waitFor(() => {
      expect((mockFetch.mock.calls[1][0] as Request).url).toBe('http://test-api/api/v1/teacher/workspace/verification/');
    });
  });
});
