/**
 * The teaching tools that sat on the Classes page (planning a lesson, Live Now with the Teams button, Planned
 * Lessons, Replays and live attendance) have their own Teach live page; Classes is the design everyone sees.
 */
import { render, screen } from '@testing-library/react-native';

let mockMemberships: { institution: number; institution_name: string; role: string; status: string }[] = [];

jest.mock('@/lib/auth/auth-context', () => ({
  ...jest.requireActual('@/lib/auth/auth-context'),
  useMe: () => ({ data: { id: 1, role: 'teacher', full_name: 'Sarah N.', memberships: mockMemberships, children: [] }, isPending: false, error: null }),
}));
jest.mock('@/lib/lessons/queries', () => ({
  ...jest.requireActual('@/lib/lessons/queries'),
  useLiveSessions: () => ({ data: [], isPending: false, error: null }),
  useLessons: () => ({ data: [], isPending: false, error: null }),
}));
jest.mock('@/features/learner/live/TeachPanel', () => ({
  TeachPanel: () => {
    const { Text: T } = jest.requireActual('react-native');
    return <T>Plan a Lesson</T>;
  },
}));
jest.mock('@/features/live-attendance/LiveClassAttendance', () => ({
  LiveClassAttendance: () => {
    const { Text: T } = jest.requireActual('react-native');
    return <T>Live Class Attendance</T>;
  },
}));

jest.mock('@/lib/tutoring/queries', () => ({ useRescueBookings: () => ({ data: [], isPending: false, error: null }) }));
jest.mock('@/features/learner/live/TeachTutoring', () => ({ TeachTutoring: () => null }));

// eslint-disable-next-line import/first -- the route must load after the mocks above
import TeachLiveScreen from '@/app/(app)/teach-live';

describe('the Teach live page', () => {
  it("holds a school teacher's lesson planning and live attendance", async () => {
    mockMemberships = [{ institution: 1, institution_name: 'Kampala Hill School', role: 'subject_teacher', status: 'active' }];
    await render(<TeachLiveScreen />);
    expect(screen.getByText('Teach live')).toBeTruthy();
    expect(screen.getByText('Plan a Lesson')).toBeTruthy();
    expect(screen.getByText('Live Class Attendance')).toBeTruthy();
  });
});
