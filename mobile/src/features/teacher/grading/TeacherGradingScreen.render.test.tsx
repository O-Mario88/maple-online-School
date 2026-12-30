/**
 * Marking opens work nobody has marked with nothing scored, and will not save until the teacher has
 * scored it. The audit of 24 December 2026 (F-49) found the real page opening every unmarked hand-in
 * at 78 of 100, "B (Good)", with Save & Next Student ready, so one press recorded a mark nobody gave.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { TeacherSpeedGraderBoard } from './TeacherGradingScreen';
import { fromApi } from './grading-data';

jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useLocalSearchParams: () => ({}),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), setParams: jest.fn() },
}));

const assignment = { id: 1, title: 'Profit and loss', instructions: '', max_score: 100, due_at: null, total_submissions: 1, graded_count: 0 };

const page = fromApi({
  assignments: [assignment],
  active_assignment: assignment,
  counts: { to_grade: 1, graded: 0, total: 1 },
  submissions: [
    {
      id: 7,
      assessment_id: 1,
      student_id: 3,
      student_name: 'Amina K.',
      student_email: 'amina@example.test',
      avatar_url: '',
      status: 'needs_review',
      submitted_at: '2026-12-24T08:00:00Z',
      filename: '',
      answer_text: 'My answers.',
      solution: '',
      final_answer: '',
      graph: '',
      code: '',
      code_language: '',
      files: [],
      steps: [],
      score: null,
      suggested_score: null,
      max_score: 100,
      feedback: '',
      graded_at: null,
      rubric_scores: {},
      quick_comments: [],
      version: 0,
      levels: {},
      draft: null,
      suggestion: null,
    },
  ],
  assistant: false,
});

const draw = async (onSaveGrade = jest.fn(async () => undefined), vm = page) => {
  await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 1280, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <TeacherSpeedGraderBoard
        vm={vm}
        showModeTabs={false}
        activitiesWaiting={0}
        projectsWaiting={0}
        busy={false}
        onSelectAssignment={() => undefined}
        onSaveGrade={onSaveGrade}
      />
    </SafeAreaProvider>,
  );
  return onSaveGrade;
};

const isOff = (name: string) => screen.getByRole('button', { name }).props.accessibilityState?.disabled === true;

describe('marking work nobody has marked', () => {
  it('shows no score and keeps both save buttons off', async () => {
    const save = await draw();
    expect(await screen.findByText('Not scored yet')).toBeTruthy();
    expect(screen.queryByText('B (Good)')).toBeNull();
    expect(screen.queryByText(/Rubric total 78\/100/)).toBeNull();
    expect(screen.getByText(/Rubric total not scored yet/)).toBeTruthy();
    expect(isOff('Save & Next Student')).toBe(true);
    expect(isOff('Save Only')).toBe(true);
    await fireEvent.press(screen.getByRole('button', { name: 'Save & Next Student' }));
    expect(save).not.toHaveBeenCalled();
  });

  it('saves the score the teacher gave once they have scored it', async () => {
    const save = await draw();
    await screen.findByText('Not scored yet');
    await fireEvent.press(screen.getByRole('button', { name: 'Increase Correctness' }));
    expect(screen.queryByText('Not scored yet')).toBeNull();
    expect(isOff('Save Only')).toBe(false);
    await fireEvent.press(screen.getByRole('button', { name: 'Save Only' }));
    await screen.findByText(/Rubric total 2\/100/);
    expect(save).toHaveBeenCalledWith(7, expect.objectContaining({ score: 2, rubric_scores: { correctness: 2, method: 0, communication: 0, presentation: 0 } }));
  });
});

it('shows what a mark counts towards and saves the level it shows (audit A09)', async () => {
  const own = [
    { key: 'c1', title: 'Correctness', description: '', weight: 0.6, marks: 3, outcome: { id: 347, text: 'Works out percentage profit' } },
    { key: 'c2', title: 'Layout', description: '', weight: 0.4, marks: 2 },
  ];
  const save = await draw(undefined, { ...page, submissions: page.submissions.map((s) => ({ ...s, maxScore: 5, ownRubric: own })) });
  expect(await screen.findByText('Works out percentage profit')).toBeTruthy();
  // Until it is marked it shows no level: unmarked work is never a zero.
  expect(screen.getByText('Correctness, out of 3')).toBeTruthy();
  expect(screen.queryByText('Basic')).toBeNull();
  for (let i = 0; i < 3; i += 1) await fireEvent.press(screen.getByRole('button', { name: 'Increase Correctness' }));
  expect(screen.getByText('Correctness, 3 of 3')).toBeTruthy();
  expect(screen.getByText('Outstanding')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Save Only' }));
  await screen.findByText('Outstanding');
  expect(save).toHaveBeenCalledWith(7, expect.objectContaining({ score: 3, rubric_scores: { c1: 3, c2: 0 }, levels: { c1: 'demonstrating' } }));
});
