/**
 * Audit finding F-007: the registrar (an accountant's second role) keeps the attendance register, but the live-class
 * totals are for the school's leaders. The page leaves them out for anyone else instead of showing a refusal.
 */
import { render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { Text } from 'react-native';

let mockRole = 'headteacher';
jest.mock('@/lib/auth/auth-context', () => ({
  ...jest.requireActual('@/lib/auth/auth-context'),
  useMe: () => ({
    data: { id: 1, full_name: 'Ruth A.', role: 'institution', memberships: [{ role: mockRole, status: 'active', institution_id: 5, institution_name: 'Kampala Hill School' }] },
  }),
}));
jest.mock('@/lib/inbox/queries', () => ({ useUnreadCount: () => ({ data: 0 }) }));
jest.mock('@/lib/school/queries', () => ({ useAttendancePage: () => ({ data: {}, isError: false }) }));
jest.mock('@/lib/school/attendance-design', () => ({
  attendanceDesign: () => ({ dates: [], legend: [], allGrades: [], allAlerts: [], staff: [], attendance: { date: 'Today' } }),
  attendanceCsv: () => '',
}));
jest.mock('@/features/school/admin/AttendanceViews', () => ({
  AttendanceDesk: ({ live }: { live: { extra?: ReactNode } }) => mockPage(live.extra),
  AttendancePhone: ({ live }: { live: { extra?: ReactNode } }) => mockPage(live.extra),
}));
jest.mock('@/features/live-attendance/LiveClassAttendance', () => ({ LiveClassAttendance: () => mockPanel() }));

const mockPanel = () => <Text>Live Class Attendance</Text>;
const mockPage = (extra: ReactNode) => (
  <>
    <Text>The register</Text>
    {extra}
  </>
);

// eslint-disable-next-line import/first -- load after the mocks
import { LiveAttendance } from './LiveAttendance';

describe('the school’s attendance page', () => {
  it.each([
    ['headteacher', 1],
    ['registrar', 0],
  ])('shows a %s the live-class totals %i time(s)', async (role, times) => {
    mockRole = role;
    await render(<LiveAttendance />);
    expect(screen.getByText('The register')).toBeTruthy();
    expect(screen.queryAllByText('Live Class Attendance')).toHaveLength(times);
  });
});
