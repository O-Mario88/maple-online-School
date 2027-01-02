/**
 * Marking's activities tab opens Edwin's marking workspace for work that carries marks, from the work that waits and
 * from the teacher's own activities. Work assessed by level alone keeps the screen it is assessed on here.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';

import type { StaffActivitySummary, WaitingAttempt } from './activities-api';
import { ActivityMarking } from './ActivityMarking';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (to: string) => mockPush(to), setParams: jest.fn() }, useLocalSearchParams: () => ({}) }));

let mockWaiting: WaitingAttempt[] = [];
let mockMine: StaffActivitySummary[] = [];
jest.mock('./activities-api', () => ({
  useWaitingActivityWork: () => ({ data: mockWaiting, isPending: false, error: null }),
  useStaffActivities: () => ({ data: mockMine, isPending: false, error: null }),
}));
jest.mock('./AssessWork', () => {
  const { Text } = jest.requireActual('react-native');
  return { AssessWork: () => <Text>The level-only screen</Text> };
});
jest.mock('./ExerciseOverview', () => ({ ExerciseOverview: () => null }));

const work = (total: number | null): WaitingAttempt => ({
  id: 41, activity: 18, kind: 'integration', title: 'Starting a School Business', class_name: 'S1', subject_name: 'Mathematics',
  learner: 77, learner_name: 'Amina Nakato', submitted_at: '2026-12-24T09:00:00Z', submissions: 1, total_marks: total,
});
const activity = (more: Partial<StaffActivitySummary>): StaffActivitySummary => ({
  id: 18, kind: 'integration', title: 'Starting a School Business', status: 'published', origin: 'school', class_name: 'S1', subject_name: 'Mathematics',
  school_name: 'Maple Practice School', updated_at: '2026-12-24T09:00:00Z', waiting: 1, follow_up_only: false, total_marks: 20, ...more,
});

describe('marking an activity', () => {
  beforeEach(() => {
    mockPush.mockClear();
    mockWaiting = [];
    mockMine = [];
  });

  it('opens the workspace on the learner whose work waits, where the work carries marks', async () => {
    mockWaiting = [work(20)];
    await render(<ActivityMarking />);
    expect(screen.queryByText('The level-only screen')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Mark this work' }));
    expect(mockPush).toHaveBeenCalledWith('/teach/grading/activity/18?learner=77');
  });

  it('keeps work assessed by level alone on this page', async () => {
    mockWaiting = [work(null)];
    await render(<ActivityMarking />);
    expect(screen.getByText('The level-only screen')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Mark this work' })).toBeNull();
  });

  it('opens the class’s submissions from a published activity that carries marks, and from no other', async () => {
    mockMine = [activity({}), activity({ id: 19, title: 'A draft', status: 'draft' }), activity({ id: 20, title: 'By level', total_marks: null }), activity({ id: 21, title: 'A follow-up task', follow_up_only: true })];
    await render(<ActivityMarking />);
    expect(screen.getAllByRole('button', { name: /^Submissions for/ })).toHaveLength(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Submissions for Starting a School Business' }));
    expect(mockPush).toHaveBeenCalledWith('/teach/grading/activity/18');
  });

  it('opens how the class did on any published activity, by level alone too', async () => {
    mockMine = [activity({}), activity({ id: 19, title: 'A draft', status: 'draft' }), activity({ id: 20, title: 'By level', total_marks: null })];
    await render(<ActivityMarking />);
    expect(screen.getAllByRole('button', { name: /^Class results for/ })).toHaveLength(2);
    await fireEvent.press(screen.getByRole('button', { name: 'Class results for By level' }));
    expect(mockPush).toHaveBeenCalledWith('/teach/assignments?tab=activities&results=activity-20&from=marking');
  });
});
