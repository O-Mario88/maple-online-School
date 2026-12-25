/**
 * The learner's Assignments on the real API, drawn as its design: each piece of work under the design's filters with
 * its class, subject and topic and when it is due, a draft kept on Maple under Offline drafts, a mark as its score;
 * the learner's projects open in their subject, and their subjects are one press away.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import AssignmentsScreen from '@/app/(app)/learn/assignments';

const mockPush = jest.fn();

jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useLocalSearchParams: () => ({}),
  router: { push: (...a: unknown[]) => mockPush(...a), replace: jest.fn(), back: jest.fn(), setParams: jest.fn() },
}));
jest.mock('@/features/learner/assignments/work-api', () => ({
  useLearnerWork: () => ({
    data: [
      { id: '41', title: 'Sharing fractions', subject: 'P6 · Mathematics · Fractions', due: 'Fri 18 Dec · 23:59', state: 'due', max: 20, kind: 'assignment', stepsDone: 0, stepsTotal: 0 },
      { id: '42', title: 'Plant cells', subject: 'P6 · Science', due: 'Sat · 16:00', state: 'draft', max: 20, kind: 'assignment', stepsDone: 1, stepsTotal: 3 },
      { id: '43', title: 'Long division', subject: 'P6 · Mathematics', due: 'Marked last week', state: 'graded', max: 20, score: 17, kind: 'assignment', stepsDone: 3, stepsTotal: 3 },
      { id: '44', title: 'Fractions topic check', subject: 'P6 · Mathematics', due: 'Marked 10 Dec', state: 'graded', max: 100, score: 90, kind: 'quiz', stepsDone: 0, stepsTotal: 0 },
    ],
    isPending: false,
    isSuccess: true,
    isError: false,
    error: null,
  }),
}));
jest.mock('@/features/learner/records-api', () => ({
  useLearnerProjectBoard: () => ({ data: { projects: [] }, isPending: false, isError: false, error: null }),
  learnerAssetSource: (p: string) => ({ uri: p }),
}));
jest.mock('@/features/learner/subjects/project-api', () => ({
  useLearnerProjects: () => ({
    data: [
      {
        id: 7,
        title: 'A school garden plan',
        framing: '',
        origin: 'school',
        status: 'published',
        type: 'agricultural',
        grouping: 'group',
        weeks: 4,
        due_at: null,
        team_status: 'final_submitted',
        milestones: 2,
        handed_in: 2,
        subject_key: 'class-12',
        subject_name: 'Mathematics',
        level_name: 'P6',
      },
    ],
    isPending: false,
    isError: false,
    error: null,
  }),
}));
jest.mock('@/features/learner/subjects/subjects-api', () => ({
  useSubjectLibrary: () => ({
    data: {
      context: { ready: true, curriculum: '', country: 'UG', levels: [{ id: 6, name: 'P6' }], schools: [] },
      subjects: [
        {
          key: 'class-12',
          name: 'Mathematics',
          slug: 'mathematics',
          subject: 1,
          class: 12,
          level: { id: 6, name: 'P6', board: 'uneb-ple' },
          topics: 3,
          resources: 2,
          kinds: {},
          lessons: 3,
          done: 1,
          activities: 5,
          exercises: 1,
          latest_topic: 'Fractions',
        },
      ],
    },
    isPending: false,
    isError: false,
    error: null,
  }),
}));

const draw = () =>
  render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 1280, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <AssignmentsScreen />
    </SafeAreaProvider>,
  );

describe('Assignments on the API', () => {
  beforeEach(() => mockPush.mockClear());

  it('shows each piece of work with its class, subject and topic and when it is due', async () => {
    await draw();
    expect(screen.getByText('P6 · Mathematics · Fractions')).toBeTruthy();
    expect(screen.getByText('Fri 18 Dec · 23:59')).toBeTruthy();
    expect(screen.getByText('17/20')).toBeTruthy();
  });

  it('keeps drafts under Offline drafts and opens one in its workspace', async () => {
    await draw();
    await fireEvent.press(screen.getByText('Offline drafts'));
    expect(screen.queryByText('P6 · Mathematics · Fractions')).toBeNull();
    await fireEvent.press(screen.getByText('Plant cells'));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/learn/assignments/[id]', params: { id: '42' } });
  });

  it('lists everything first, and the Filter narrows it to assignments, topic checks or one subject', async () => {
    await draw();
    expect(screen.getByText('All  4')).toBeTruthy();
    expect(screen.getByText('Fractions topic check')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Filter' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Assignments' }));
    expect(screen.queryByText('Fractions topic check')).toBeNull();
    await fireEvent.press(screen.getByRole('radio', { name: 'Topic checks' }));
    expect(screen.queryByText('Long division')).toBeNull();
    await fireEvent.press(screen.getByRole('radio', { name: 'Everything' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Science' }));
    expect(screen.queryByText('Long division')).toBeNull();
    expect(screen.getByText('All  1')).toBeTruthy();
  });

  it('opens marked work at its feedback', async () => {
    await draw();
    await fireEvent.press(screen.getByText('Long division'));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/learn/assignments/[id]/feedback', params: { id: '43' } });
  });

  it('lists the learner’s projects and opens one in its subject', async () => {
    await draw();
    await fireEvent.press(screen.getByText('A school garden plan'));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/learn/subjects/[key]',
      params: { key: 'class-12', tab: 'projects', project: '7' },
    });
    expect(screen.getByText('Final report handed in')).toBeTruthy();
  });

  it('opens a subject from the learner’s subjects', async () => {
    await draw();
    expect(screen.getByText('5 activities')).toBeTruthy();
    expect(screen.getByText('1 exercise')).toBeTruthy();
    await fireEvent.press(screen.getByText('P6 · Fractions'));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/learn/subjects/[key]', params: { key: 'class-12' } });
  });

  it('puts the first open piece of work in the banner, and opens it from there', async () => {
    await draw();
    expect(screen.getByText(/Due Fri 18 Dec at 23:59/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Start work'));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/learn/assignments/[id]', params: { id: '41' } });
  });

  it('names no curriculum the API did not', async () => {
    await draw();
    expect(screen.queryByText(/NCDC/)).toBeNull();
    expect(screen.queryByText(/UNEB/)).toBeNull();
  });
});
