/**
 * Marking opens work nobody has marked with nothing scored, and will not save until the teacher has
 * scored it. The audit of 24 December 2026 (F-49) found the real page opening every unmarked hand-in
 * at 78 of 100, "B (Good)", with Save & Next Student ready, so one press recorded a mark nobody gave.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { TeacherSpeedGraderBoard } from './TeacherGradingScreen';
import { fromApi } from './grading-data';
import { KEEP_AFTER_MS } from './useKeptMarks';

const mockPaper = jest.fn();
jest.mock('./PaperMarking', () => ({ PaperMarking: ({ work }: { work: { id: number } }) => mockPaper(work.id) ?? null, PaperStudentView: () => null }));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useLocalSearchParams: () => ({}),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), setParams: jest.fn() },
}));

const assignment = { id: 1, title: 'Profit and loss', instructions: '', max_score: 100, due_at: null, total_submissions: 1, graded_count: 0, paper: null };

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
      returns: [],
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

describe('returning work for changes, and a mark left unfinished (audit A27)', () => {
  const board = (extra: object, vm = page) => (
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 1280, height: 900 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <TeacherSpeedGraderBoard vm={vm} showModeTabs={false} activitiesWaiting={0} projectsWaiting={0} busy={false} onSelectAssignment={() => undefined} onSaveGrade={async () => undefined} {...extra} />
    </SafeAreaProvider>
  );
  const as = (change: object) => ({ ...page, submissions: page.submissions.map((s) => ({ ...s, ...change })) });
  const back = { id: 3, note: 'Show the step where you divide.', handInBy: '2027-01-01T15:00:00Z', returnedAt: '2026-12-31T08:00:00Z', handedInAt: '2026-12-30T08:00:00Z', cameBackAt: null, answerText: 'My first answers.', handIn: null };

  it('asks what to change and by when, and gives no mark', async () => {
    const onReturnWork = jest.fn(async (_id: number, _request: { note: string; handInBy: string }) => undefined);
    await render(board({ onReturnWork }));
    await fireEvent.press(screen.getByRole('button', { name: 'Return for changes' }));
    expect(screen.getByText('No mark yet')).toBeTruthy();
    expect(isOff('Return to Amina')).toBe(true);
    await fireEvent.changeText(screen.getByLabelText('What to change'), '  Show the step where you divide. ');
    await fireEvent.press(screen.getByRole('button', { name: 'Return to Amina' }));
    expect(onReturnWork).toHaveBeenCalledWith(7, { note: 'Show the step where you divide.', handInBy: expect.stringMatching(/T15:00:00.000Z$/) });
    await waitFor(() => expect(screen.queryByText('No mark yet')).toBeNull());
  });

  it('keeps the box open with the server’s reason when it is refused', async () => {
    await render(board({ onReturnWork: async () => Promise.reject(new Error('This work has a mark already.')) }));
    await fireEvent.press(screen.getByRole('button', { name: 'Return for changes' }));
    await fireEvent.changeText(screen.getByLabelText('What to change'), 'Show it.');
    await fireEvent.press(screen.getByRole('button', { name: 'Return to Amina' }));
    expect(await screen.findByText('This work has a mark already.')).toBeTruthy();
  });

  it('can’t be marked or returned again while the learner has it back', async () => {
    await render(board({ onReturnWork: jest.fn() }, as({ status: 'returned', returns: [back] })));
    await fireEvent.press(screen.getByRole('tab', { name: /^All/ }));
    expect(screen.getAllByText('Returned').length).toBeGreaterThan(0);
    expect(screen.getByText('You asked: Show the step where you divide.')).toBeTruthy();
    expect(screen.getByText('Returned Thu, 31 Dec. Amina has until Fri, 1 Jan · 6:00 PM to hand it in again.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Return for changes' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Increase Correctness' }));
    expect(isOff('Save Only')).toBe(true);
  });

  it('shows the first answer beside the new one', async () => {
    await render(board({ onReturnWork: jest.fn() }, as({ returns: [{ ...back, cameBackAt: '2027-01-01T08:00:00Z' }] })));
    expect(screen.getByText('My answers.')).toBeTruthy();
    expect(screen.getByText('First answer, handed in Wed, 30 Dec')).toBeTruthy();
    expect(screen.getByText('My first answers.')).toBeTruthy();
  });

  it('opens on the mark the teacher left, and says it is not sent', async () => {
    await render(board({}, as({ kept: { score: 60, feedback: 'Check question 2.', rubricScores: { correctness: 30, method: 20, communication: 6, presentation: 4 }, quickComments: ['Well done!'] } })));
    expect(screen.getAllByText('Not sent yet').length).toBeGreaterThan(0);
    expect(screen.getByText('30/40')).toBeTruthy();
    expect(screen.getByDisplayValue('Check question 2.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Well done!' }).props.accessibilityState?.selected).toBe(true);
    expect(isOff('Save Only')).toBe(false);
  });

  it('keeps an unfinished mark once, shortly after the last change, and never after the mark is saved', async () => {
    jest.useFakeTimers();
    try {
      const onKeepMark = jest.fn(async () => undefined);
      const onSaveGrade = jest.fn(async () => undefined);
      await render(board({ onKeepMark, onSaveGrade }));
      await fireEvent.changeText(screen.getByLabelText('Teacher feedback'), 'Good start.');
      await act(async () => void jest.advanceTimersByTime(KEEP_AFTER_MS));
      expect(onKeepMark).toHaveBeenLastCalledWith(7, { score: null, feedback: 'Good start.', rubricScores: {}, quickComments: [] });
      await fireEvent.press(screen.getByRole('button', { name: 'Increase Correctness' }));
      await fireEvent.press(screen.getByRole('button', { name: 'Increase Correctness' }));
      await act(async () => void jest.advanceTimersByTime(KEEP_AFTER_MS));
      expect(onKeepMark).toHaveBeenCalledTimes(2);
      expect(onKeepMark).toHaveBeenLastCalledWith(7, expect.objectContaining({ score: 4, feedback: 'Good start.' }));

      await fireEvent.press(screen.getByRole('button', { name: 'Increase Correctness' }));
      await fireEvent.press(screen.getByRole('button', { name: 'Save Only' }));
      await act(async () => void jest.advanceTimersByTime(KEEP_AFTER_MS * 2));
      expect(onSaveGrade).toHaveBeenCalledTimes(1);
      expect(onKeepMark).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
  });

  it('keeps what was typed when the teacher leaves the page at once', async () => {
    const onKeepMark = jest.fn(async () => undefined);
    await render(board({ onKeepMark }));
    await fireEvent.changeText(screen.getByLabelText('Teacher feedback'), 'Good start.');
    await screen.unmount();
    await waitFor(() => expect(onKeepMark).toHaveBeenCalledTimes(1));
  });
});

it('marks a set past paper answer by answer, with no rubric and no return for changes (audit PP09)', async () => {
  const paper = { ...page, activeAssignment: page.activeAssignment && { ...page.activeAssignment, isPaper: true } };
  await draw(undefined, paper);
  expect(mockPaper).toHaveBeenCalledWith(7);
  expect(screen.queryByText('Rubric Breakdown')).toBeNull();
  expect(screen.queryByText('Return for changes')).toBeNull();
});
