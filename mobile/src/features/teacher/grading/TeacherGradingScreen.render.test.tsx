/**
 * Marking opens work nobody has marked with nothing scored, and will not save until the teacher has
 * scored it. The audit of 24 December 2026 (F-49) found the real page opening every unmarked hand-in
 * at 78 of 100, "B (Good)", with its save button ready, so one press recorded a mark nobody gave.
 */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { TeacherSpeedGraderBoard } from './TeacherGradingScreen';
import { fromApi } from './grading-data';
import { HOLD_STEP_MS } from './StepTap';
import { KEEP_AFTER_MS } from './useKeptMarks';

const mockPaper = jest.fn();
jest.mock('./PaperMarking', () => ({ PaperMarking: ({ work }: { work: { id: number } }) => mockPaper(work.id) ?? null, PaperStudentView: () => null }));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useLocalSearchParams: () => ({}),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), setParams: jest.fn() },
}));

const assignment = { id: 1, title: 'Profit and loss', instructions: '', max_score: 100, due_at: null, total_submissions: 1, graded_count: 0, paper: null, peer_review: false };

const page = fromApi({
  assignments: [assignment],
  active_assignment: assignment,
  counts: { to_grade: 1, graded: 0, total: 1, waiting: 1 },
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
      attempts: [],
      originality: null, peer_reviews: [], reviews_given: 0,
    },
  ],
  assistant: false,
});

const draw = async (onSaveGrade = jest.fn(async () => undefined), vm = page, extra: object = {}) => {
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
        {...extra}
      />
    </SafeAreaProvider>,
  );
  return onSaveGrade;
};

it('lets the teacher hold a classmate’s review back, and share one that came after the mark', async () => {
  const [liam] = page.submissions;
  const review = { id: 4, reviewer: 'Sarah N.', strengths: 'Your reason is clear.', improve: 'Say why it is a square.', criteria: [], given_at: '2027-01-02T09:00:00Z', decision: '' as const, reached: false };
  const onDecideReview = jest.fn();
  await draw(undefined, { ...page, submissions: [{ ...liam, peer: { given: 1, reviews: [review] } }] }, { onDecideReview });
  expect(screen.getByText('Amina has reviewed 1 classmate.')).toBeTruthy();
  expect(screen.getByText('Goes with the mark')).toBeTruthy();
  expect(screen.queryByText('Share with Amina')).toBeNull();
  await fireEvent.press(screen.getByText('Hold back'));
  expect(onDecideReview).toHaveBeenCalledWith(4, 'held');
  await screen.unmount();
  await draw(undefined, { ...page, submissions: [{ ...liam, status: 'graded', score: 70, peer: { given: 0, reviews: [review] } }] }, { onDecideReview });
  expect(screen.getByText('Amina hasn’t reviewed a classmate yet.')).toBeTruthy();
  await fireEvent.press(screen.getByText('Share with Amina'));
  expect(onDecideReview).toHaveBeenLastCalledWith(4, 'shared');
});

it('shows the wording shared with a classmate only where the teacher asked, and opens that work', async () => {
  await draw();
  expect(screen.queryByText('Originality Check')).toBeNull();
  await screen.unmount();
  const [liam] = page.submissions;
  const shared = { compared: true, matches: [{ submissionId: 8, studentName: 'Sarah N.', percent: 64, passages: ['the area grows fastest when the sides are equal'] }] };
  await draw(undefined, { ...page, submissions: [{ ...liam, shared }, { ...liam, id: 8, studentName: 'Sarah N.', shared: { compared: true, matches: [] } }] });
  expect(screen.getByText('64% of these words are also in Sarah N.’s work.')).toBeTruthy();
  expect(screen.getByText('the area grows fastest when the sides are equal')).toBeTruthy();
  await fireEvent.press(screen.getByRole('link', { name: 'Open Sarah N.’s work' }));
  expect(screen.getByText('Nothing shared')).toBeTruthy();
});

const isOff = (name: string) => screen.getByRole('button', { name }).props.accessibilityState?.disabled === true;

const CRITERIA = ['Correctness', 'Working & Method', 'Communication', 'Presentation'] as const;
/** Gives each criterion named one step of marks. */
const markEach = async (names: readonly string[]) => {
  for (const name of names) await fireEvent.press(screen.getByRole('button', { name: `Increase ${name}` }));
};

/** Beside Return for changes and Check Hints, a phone gave the learner's name no width at all (iPhone, 1 January 2027). */
it('opens how the class did from the work being marked, and offers nothing in the sample', async () => {
  const onResults = jest.fn();
  await draw(undefined, page, { onResults });
  await fireEvent.press(screen.getByRole('button', { name: 'Class Results' }));
  expect(onResults).toHaveBeenCalledWith(page.activeAssignment?.id);
  await screen.unmount();
  await draw();
  expect(screen.queryByRole('button', { name: 'Class Results' })).toBeNull();
});

it('keeps room for the learner’s name beside the buttons', async () => {
  await draw(undefined, page, { onReturnWork: jest.fn() });
  const head = screen.getByTestId('work-head-words');
  expect(within(head).getByText('Amina K.')).toBeTruthy();
  expect(StyleSheet.flatten(head.props.style)).toMatchObject({ minWidth: 220 });
});

describe('marking work nobody has marked', () => {
  it('shows no score, and offers neither a draft nor Submit before anything is marked', async () => {
    const save = await draw();
    expect(await screen.findByText('Not scored yet')).toBeTruthy();
    expect(screen.queryByText('B (Good)')).toBeNull();
    expect(screen.getByText(/Rubric total not scored yet/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Submit' })).toBeNull();
    expect(isOff('Save Draft & Next Student')).toBe(true);
    expect(isOff('Save Draft')).toBe(true);
    await fireEvent.press(screen.getByRole('button', { name: 'Save Draft' }));
    expect(save).not.toHaveBeenCalled();
  });

  it('holds the mark while a criterion is not marked, and gives Submit once all of them are (Edwin, 31 December 2026)', async () => {
    const save = await draw();
    await markEach(CRITERIA.slice(0, 3));
    expect(screen.getByText('Not finished')).toBeTruthy();
    expect(screen.getByText('3 of 4 criteria marked. Amina sees no mark until all are marked and you submit it.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Submit' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Save Draft' }));
    expect(save).not.toHaveBeenCalled();

    // Nothing out of ten is a mark too: the teacher gives it, the page never does.
    await fireEvent.press(screen.getByRole('button', { name: 'Decrease Presentation' }));
    expect(screen.queryByRole('button', { name: 'Save Draft' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Submit & Next Student' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Submit' }));
    await screen.findByText(/Rubric total 3\/100/);
    expect(save).toHaveBeenCalledWith(7, expect.objectContaining({ score: 3, rubric_scores: { correctness: 1, method: 1, communication: 1, presentation: 0 } }));
  });

  it('keeps the draft at once when Save Draft is pressed, with only what was marked', async () => {
    const onKeepMark = jest.fn(async () => undefined);
    await draw(undefined, page, { onKeepMark });
    await markEach(['Correctness']);
    await fireEvent.press(screen.getByRole('button', { name: 'Save Draft' }));
    await waitFor(() => expect(onKeepMark).toHaveBeenCalledWith(7, { score: null, feedback: '', rubricScores: { correctness: 1 }, quickComments: [], reason: '' }));
  });
});

/** A criterion out of forty went up two at a time: no teacher could give 35 (iPhone, 1 January 2027). */
it('gives any whole mark: a press moves it by one, and holding the button runs it on', async () => {
  jest.useFakeTimers();
  try {
    await draw();
    const more = screen.getByRole('button', { name: 'Increase Correctness' });
    /** Time goes by, with the page drawn after each step as it is for a person. */
    const wait = async (steps: number) => {
      for (let i = 0; i < steps; i += 1) await act(async () => void jest.advanceTimersByTime(HOLD_STEP_MS));
    };
    await fireEvent.press(more);
    expect(screen.getByText('1/40')).toBeTruthy();
    await fireEvent(more, 'longPress');
    await wait(10);
    await fireEvent(more, 'pressOut');
    expect(screen.getByText('11/40')).toBeTruthy();
    await wait(10);
    expect(screen.getByText('11/40')).toBeTruthy();
    // It stops at the top.
    await fireEvent(more, 'longPress');
    await wait(35);
    expect(screen.getByText('40/40')).toBeTruthy();
  } finally {
    jest.useRealTimers();
  }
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
  await fireEvent.press(screen.getByRole('button', { name: 'Decrease Layout' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Submit' }));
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
    await markEach(CRITERIA);
    expect(isOff('Submit')).toBe(true);
  });

  it('shows the first answer beside the new one', async () => {
    await render(board({ onReturnWork: jest.fn() }, as({ returns: [{ ...back, cameBackAt: '2027-01-01T08:00:00Z' }] })));
    expect(screen.getByText('My answers.')).toBeTruthy();
    expect(screen.getByText('First answer, handed in Wed, 30 Dec')).toBeTruthy();
    expect(screen.getByText('My first answers.')).toBeTruthy();
  });

  it('opens on the mark the teacher left, and says it is not sent', async () => {
    await render(board({}, as({ kept: { score: 60, feedback: 'Check question 2.', rubricScores: { correctness: 30, method: 20, communication: 6, presentation: 4 }, quickComments: ['Well done!'], reason: '' } })));
    expect(screen.getAllByText('Not sent yet').length).toBeGreaterThan(0);
    expect(screen.getByText('30/40')).toBeTruthy();
    expect(screen.getByDisplayValue('Check question 2.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Well done!' }).props.accessibilityState?.selected).toBe(true);
    expect(isOff('Submit')).toBe(false);
  });

  it('keeps an unfinished mark once, shortly after the last change, and never after the mark is saved', async () => {
    jest.useFakeTimers();
    try {
      const onKeepMark = jest.fn(async () => undefined);
      const onSaveGrade = jest.fn(async () => undefined);
      await render(board({ onKeepMark, onSaveGrade }));
      await fireEvent.changeText(screen.getByLabelText('Teacher feedback'), 'Good start.');
      await act(async () => void jest.advanceTimersByTime(KEEP_AFTER_MS));
      expect(onKeepMark).toHaveBeenLastCalledWith(7, { score: null, feedback: 'Good start.', rubricScores: {}, quickComments: [], reason: '' });
      await fireEvent.press(screen.getByRole('button', { name: 'Increase Correctness' }));
      await fireEvent.press(screen.getByRole('button', { name: 'Increase Correctness' }));
      await act(async () => void jest.advanceTimersByTime(KEEP_AFTER_MS));
      expect(onKeepMark).toHaveBeenCalledTimes(2);
      expect(onKeepMark).toHaveBeenLastCalledWith(7, { score: null, feedback: 'Good start.', rubricScores: { correctness: 2 }, quickComments: [], reason: '' });

      await markEach(CRITERIA);
      await fireEvent.press(screen.getByRole('button', { name: 'Submit' }));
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

describe('attempts, late work and a mark that changes (audit A31, A33, A34)', () => {
  const attempt = (number: number, answerText: string, lateSeconds: number, plan = '') => ({ number, handedInAt: '2026-12-24T08:00:00Z', lateSeconds, understanding: '', plan, answerText, handIn: null });
  const as = (change: object) => ({ ...page, submissions: page.submissions.map((s) => ({ ...s, ...change })) });

  it('opens each attempt with what was planned, and says how late the work was', async () => {
    await draw(undefined, as({ answerText: 'My second answers.', attempts: [attempt(1, 'My first answers.', 0, 'Divide by the cost.'), attempt(2, 'My second answers.', 90_000)] }));
    expect(screen.getByText('Late, 1 day after it was due')).toBeTruthy();
    expect(screen.getByText('Late')).toBeTruthy();
    expect(screen.getByText('My second answers.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('radio', { name: 'Attempt 1' }));
    expect(screen.getByText('My first answers.')).toBeTruthy();
    expect(screen.queryByText('My second answers.')).toBeNull();
    expect(screen.getByText('Plan: Divide by the cost.')).toBeTruthy();
    expect(screen.queryByText('Late, 1 day after it was due')).toBeNull();
  });

  it('changes a mark the learner has only with a reason', async () => {
    const save = await draw(undefined, as({ status: 'graded', score: 60, rubricScores: { correctness: 30, method: 20, communication: 6, presentation: 4 } }));
    await fireEvent.press(screen.getByRole('tab', { name: /^All/ }));
    expect(screen.queryByLabelText('Why the mark changes')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Increase Correctness' }));
    expect(screen.getByText('Amina and Amina’s parent read this with the new mark. The old mark is kept.')).toBeTruthy();
    expect(isOff('Submit Change')).toBe(true);
    await fireEvent.changeText(screen.getByLabelText('Why the mark changes'), ' I missed line 3. ');
    await fireEvent.press(screen.getByRole('button', { name: 'Submit Change' }));
    await waitFor(() => expect(save).toHaveBeenCalledWith(7, expect.objectContaining({ score: 61, reason: 'I missed line 3.' })));
  });
});
