/** "Submit & Next Student" on a phone: the page goes up to the next learner, so no mark is given to the wrong one. */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ShellContext } from '@/components/ui';

import { TeacherSpeedGraderBoard } from './TeacherGradingScreen';
import { fromApi } from './grading-data';

const mockFollow = jest.fn();
jest.mock('@/components/shell/bring-into-view', () => ({
  ...jest.requireActual('@/components/shell/bring-into-view'),
  useNextInSight: (who: unknown, arrived: boolean, follow: boolean) => {
    mockFollow(who, arrived, follow);
    return { current: null };
  },
}));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useLocalSearchParams: () => ({}),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), setParams: jest.fn() },
}));

const assignment = { id: 1, title: 'Profit and loss', instructions: '', max_score: 100, due_at: null, total_submissions: 2, graded_count: 0, paper: null, peer_review: false };
const work = (id: number, name: string) => ({
  id, assessment_id: 1, student_id: id, student_name: name, student_email: '', avatar_url: '', status: 'needs_review' as const, submitted_at: '2026-12-24T08:00:00Z',
  filename: '', answer_text: 'My answers.', solution: '', final_answer: '', graph: '', code: '', code_language: '', files: [], steps: [],
  score: null, suggested_score: null, max_score: 100, feedback: '', graded_at: null, rubric_scores: {}, quick_comments: [], version: 0, levels: {},
  draft: null, suggestion: null, returns: [], attempts: [], originality: null, peer_reviews: [], reviews_given: 0,
});
const page = fromApi({
  assignments: [assignment],
  active_assignment: assignment,
  counts: { to_grade: 2, graded: 0, total: 2, waiting: 2 },
  submissions: [work(7, 'Amina K.'), work(8, 'Brian O.')],
  assistant: false,
});

const draw = (wide: boolean) =>
  render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <ShellContext.Provider value={{ inShell: true, wide }}>
        <TeacherSpeedGraderBoard
          vm={page}
          showModeTabs={false}
          activitiesWaiting={0}
          projectsWaiting={0}
          busy={false}
          onSelectAssignment={() => undefined}
          onSaveGrade={async () => undefined}
        />
      </ShellContext.Provider>
    </SafeAreaProvider>,
  );

test('on a phone the page follows the learner whose work is open', async () => {
  await draw(false);
  expect(mockFollow).toHaveBeenLastCalledWith(7, true, true);
  await fireEvent.press(screen.getByRole('button', { name: 'Next' }));
  expect(mockFollow).toHaveBeenLastCalledWith(8, true, true);
});

test('on a laptop, where the work stands beside its marks, the page stays where it is', async () => {
  await draw(true);
  expect(mockFollow).toHaveBeenLastCalledWith(7, true, false);
});

test('a mark made higher or lower is said as it changes, for a teacher who cannot see it', async () => {
  await draw(true);
  const [more] = screen.getAllByRole('button', { name: /^Increase / });
  await fireEvent.press(more);
  const marks = screen.getAllByText(/^[–\d.]+\/\d+$/).filter((x) => x.props.accessibilityLiveRegion === 'polite');
  expect(marks.length).toBe(screen.getAllByRole('button', { name: /^Increase / }).length);
});
