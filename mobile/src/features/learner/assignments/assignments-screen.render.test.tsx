/**
 * The learner's Assignments on the real API: each piece of class work shows the curriculum its teacher aligned it
 * to, the learner's projects sit under their own filter and open in their subject, and the learner's subjects are
 * one press away. Nothing names a curriculum the API did not.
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
jest.mock('@/lib/learning/queries', () => {
  const answer = (data: unknown) => () => ({ data, isPending: false, isError: false, error: null });
  return {
    useAssignments: answer([
      {
        id: 41,
        title: 'Sharing fractions',
        instructions: '',
        type: 'assignment',
        max_score: '20.00',
        is_published: true,
        due_at: null,
        builder_config: {
          curriculum: {
            country: 'UG',
            class_level_id: 6,
            class_level_name: 'P6',
            subject_id: 1,
            subject_name: 'Mathematics',
            topic_id: 61,
            topic_name: 'Fractions',
            outcome_ids: [1, 2],
            outcome_count: 2,
          },
        },
      },
    ]),
    useSubmissions: answer([]),
    useGrades: answer([]),
  };
});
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

  it('shows the curriculum the teacher aligned the work to', async () => {
    await draw();
    expect(screen.getByText(/P6 · Mathematics · Fractions · 2 outcomes/)).toBeTruthy();
  });

  it('lists the learner’s projects under Project Work and opens one in its subject', async () => {
    await draw();
    await fireEvent.press(screen.getByText('Project Work (1)'));
    expect(screen.queryByText('Sharing fractions')).toBeNull();
    await fireEvent.press(screen.getByText('A school garden plan'));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/learn/subjects/[key]',
      params: { key: 'class-12', tab: 'projects', project: '7' },
    });
    expect(screen.getByText('Final report handed in')).toBeTruthy();
  });

  it('opens a subject from the learner’s subjects', async () => {
    await draw();
    await fireEvent.press(screen.getByText(/3 topics · 2 resources/));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/learn/subjects/[key]', params: { key: 'class-12' } });
  });

  it('names no curriculum the API did not', async () => {
    await draw();
    expect(screen.queryByText(/NCDC/)).toBeNull();
    expect(screen.queryByText(/UNEB/)).toBeNull();
  });
});
