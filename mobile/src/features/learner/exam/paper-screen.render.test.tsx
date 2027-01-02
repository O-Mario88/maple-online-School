/**
 * The exam simulator in a real build, on a phone: it draws the design's exam on a practice paper from the
 * API, marks an answer as it is chosen, and offers the worked solution without a walkthrough video, since
 * Maple keeps none. With no practice papers it says so.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import type { components } from '@/lib/api/schema';

type ApiPaper = components['schemas']['PracticePaper'];

const mockPaper: ApiPaper = {
  id: 7,
  board: 'uneb-uce',
  subject: 'mathematics',
  year: 2023,
  paper: 'Paper 1',
  exam: 'UCE',
  subject_name: 'Mathematics',
  subject_short: 'Math',
  title: 'UCE Mathematics - 2023 Paper 1',
  short_title: 'UCE Math - 2023 Paper 1',
  section: 'Section A',
  sub: '',
  minutes: 90,
  questions: [1, 2].map((n) => ({
    n,
    text: `Question ${n}: find AC.`,
    figure_url: null,
    figure_label: '',
    options: ['7 cm', '8 cm', '10 cm', '12 cm'],
    domain: 'skills' as const,
    topic: { title: 'Pythagoras’ Theorem', meta: 'S2 Mathematics' },
    kind: 'choice' as const,
    marks: 1,
    // The server keeps each solution back until the question is answered.
    solution: null,
  })),
  crumbs: ['Past Papers', 'UCE Mathematics', '2023 Paper 1', 'Section A'],
  phone_crumbs: ['Past Papers', 'UCE Math 2023'],
  heading: 'UCE Mathematics - 2023 Paper 1',
  phone_heading: 'UCE Math - 2023 Paper 1',
  sections: [{ key: 'Section A', title: 'Section A', questions: 2, marks: 1 }],
  teacher: null,
  video_url: null,
  resume: null,
  set: null,
  label: 'unclassified',
  source: '',
  permitted_use: 'unrecorded',
};

const SOLUTION = {
  answer: 2,
  summary: 'The length of AC is 10 cm.',
  steps: [{ label: 'Use Pythagoras’ theorem:', math: 'AC² = AB² + BC²' }],
  scheme: { award: 'B1', answer: 'AC = 10 cm', notes: ['Units required.'] },
  walkthrough: null,
  guide: [],
};

let mockPapers: { id: number }[] = [{ id: 7 }];
type MockKept = { solutions: { n: number; solution: typeof SOLUTION }[]; answers?: Record<number, number | string>; correct?: number; solutions_open_on?: string };
const mockKeep = jest.fn(async (_: { answers: Record<number, number | string>; completed: boolean }): Promise<MockKept> => ({ solutions: [] }));
/** The device's store of unsent work, by its name. */
const mockDevice = new Map<string, unknown>();
let mockResume: ApiPaper['resume'] = null;
let mockSet: ApiPaper['set'] = null;
let mockQuestions = mockPaper.questions;
let mockLabel: ApiPaper['label'] = 'unclassified';
let mockQuery: Record<string, string> = {};
const mockStart = jest.fn((_: number, then: { onSuccess: (seconds: number) => void }) => then.onSuccess(5400));
/** The answer as the server says it back. */
const given = (answer: number | string) => ({ option: typeof answer === 'number' ? answer : null, text: typeof answer === 'string' ? answer : null });
const mockAnswer = jest.fn(async ({ n, answer }: { id: number; n: number; answer: number | string; mode: string }): Promise<{ n: number; option: number | null; text: string | null; correct: boolean | null; solution: typeof SOLUTION | null }> => ({ n, ...given(answer), correct: answer === 2, solution: SOLUTION }));

jest.mock('@/lib/mock', () => ({
  mockData: () => null,
  MOCK_DATA: false,
}));
const mockCountOpened = jest.fn();
const mockPlace = jest.fn(async () => undefined);
let mockSat: components['schemas']['PracticeSat'] | undefined;
const mockRecheck = jest.fn();
let mockRefused = false;
jest.mock('@/lib/access/access-context', () => ({ useAccess: () => ({ hasFeature: () => true }), useCountOpened: (...a: unknown[]) => mockCountOpened(...a), useRecheckPlan: (refused: boolean) => mockRecheck(refused) }));
jest.mock('@/lib/learning/queries', () => ({
  usePracticePapers: () => ({ data: mockPapers, isSuccess: true, error: null }),
  PlanNeeded: class PlanNeeded extends Error {},
  usePracticePaper: (id: number | null) => mockRefused ? { data: undefined, error: new (jest.requireMock('@/lib/learning/queries').PlanNeeded)('You’ve opened your 3 free papers this month.') } : ({ data: id === 7 ? { ...mockPaper, resume: mockResume, set: mockSet, label: mockLabel, questions: mockQuestions } : undefined, error: null, isFetchedAfterMount: true }),
  useStartMock: () => ({ mutate: mockStart, isPending: false, error: null }),
  // The server answers with the sheet it kept: the one sent, unless a test says otherwise.
  useRecordPracticeAttempt: () => async (sent: { answers: Record<number, number | string>; completed: boolean }) => ({ answers: sent.answers, written: {}, ...(await mockKeep(sent)) }),
  useAnswerPracticeQuestion: () => mockAnswer,
  useKeepSittingPlace: () => mockPlace,
  usePracticeSitting: () => ({ data: mockSat, error: null }),
}));
jest.mock('@/lib/auth/auth-context', () => ({ useMe: () => ({ data: { id: 1 } }) }));
jest.mock('@/lib/work/unsent', () => ({
  readUnsent: (_: number, work: string) => mockDevice.get(work) ?? null,
  keepUnsent: (_: number, work: string, value: unknown) => {
    mockDevice.set(work, JSON.parse(JSON.stringify(value)));
    return true;
  },
  dropUnsent: (_: number, work: string) => void mockDevice.delete(work),
}));
jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  useLocalSearchParams: () => mockQuery,
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), setParams: jest.fn(), canGoBack: () => false },
}));

// eslint-disable-next-line import/first -- the route must load after the mocks above
import PaperScreen from '@/app/(app)/learn/paper';

const draw = () =>
  render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <PaperScreen />
    </SafeAreaProvider>,
  );

/** Draws the paper and chooses to practise. */
const practise = async () => {
  const drawn = await draw();
  await fireEvent.press(screen.getByRole('button', { name: 'Start practice' }));
  return drawn;
};

/** Hands the paper in, answering the question asked first where one is. */
const submit = async () => {
  await fireEvent.press(screen.getByRole('button', { name: 'Submit Section' }));
  const yes = screen.queryByRole('button', { name: /^Hand it in/ });
  if (yes) await fireEvent.press(yes);
};

describe('the exam simulator on a practice paper from the API', () => {
  beforeEach(() => {
    mockPapers = [{ id: 7 }];
    mockKeep.mockReset();
    mockKeep.mockImplementation(async () => ({ solutions: [] }));
    mockAnswer.mockClear();
    mockResume = null;
    mockQuery = {};
  });

  it('opens the newest paper on its first question', async () => {
    await practise();
    expect(screen.getByText('UCE Math - 2023 Paper 1')).toBeTruthy();
    expect(screen.getByText('Question 1 of 2')).toBeTruthy();
    expect(screen.getByText('Question 1: find AC.')).toBeTruthy();
  });

  it('marks an answer only once it is checked, then keeps it', async () => {
    await practise();
    await fireEvent.press(screen.getByRole('radio', { name: /^B\. 8 cm/ }));
    expect(screen.queryByText(/Correct Answer/)).toBeNull();
    expect(screen.getByText('0 of 2 answered • 0 correct • 0 incorrect')).toBeTruthy();
    await fireEvent.press(screen.getByRole('radio', { name: /^C\. 10 cm/ }));
    await fireEvent.press(screen.getByRole('button', { name: 'Check Answer' }));
    expect(mockAnswer).toHaveBeenCalledWith({ id: 7, n: 1, answer: 2, mode: 'practice' });
    expect(await screen.findByText(/Correct Answer: C\. 10 cm/)).toBeTruthy();
    expect(screen.getByText('1 of 2 answered • 1 correct • 0 incorrect')).toBeTruthy();
    // A checked answer is final.
    await fireEvent.press(screen.getByRole('radio', { name: /^A\. 7 cm/ }));
    expect(screen.getByText(/Correct Answer: C\. 10 cm/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Check Answer' })).toBeNull();
  });

  it('cannot check before an option is chosen', async () => {
    await practise();
    expect(screen.getByRole('button', { name: 'Check Answer' }).props.accessibilityState).toEqual(expect.objectContaining({ disabled: true }));
  });

  it('opens the worked solution only after the answer is checked, expanding it in place', async () => {
    await practise();
    expect(screen.queryByText(/Teacher Walkthrough/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'See the Worked Solution' })).toBeNull();
    expect(screen.queryByText('AC² = AB² + BC²')).toBeNull();
    await fireEvent.press(screen.getByRole('radio', { name: /^A\. 7 cm/ }));
    expect(screen.queryByRole('button', { name: 'See the Worked Solution' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Check Answer' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'See the Worked Solution' }));
    expect(screen.getByText('AC² = AB² + BC²')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Hide the Worked Solution' }));
    expect(screen.queryByText('AC² = AB² + BC²')).toBeNull();
  });

  it('closes the worked solution again on the next question until that one is checked', async () => {
    await practise();
    await fireEvent.press(screen.getByRole('radio', { name: /^C\. 10 cm/ }));
    await fireEvent.press(screen.getByRole('button', { name: 'Check Answer' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'See the Worked Solution' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Next question' }));
    expect(screen.queryByText('AC² = AB² + BC²')).toBeNull();
    expect(screen.queryByRole('button', { name: 'See the Worked Solution' })).toBeNull();
  });

  it('keeps the submitted attempt, with the checked answers', async () => {
    await practise();
    await fireEvent.press(screen.getByRole('radio', { name: /^C\. 10 cm/ }));
    await fireEvent.press(screen.getByRole('button', { name: 'Check Answer' }));
    await screen.findByText(/Correct Answer/);
    await submit();
    expect(mockKeep).toHaveBeenCalledTimes(1);
    expect(mockKeep).toHaveBeenCalledWith({ id: 7, answers: { 1: 2 }, completed: true, mode: 'practice' });
  });

  it('says so and leaves the answer open to check again when the server could not mark it', async () => {
    mockAnswer.mockImplementationOnce(async () => {
      throw new Error('offline');
    });
    await practise();
    await fireEvent.press(screen.getByRole('radio', { name: /^C\. 10 cm/ }));
    await fireEvent.press(screen.getByRole('button', { name: 'Check Answer' }));
    expect(await screen.findByText('Your answer could not be marked. Check your connection and try again.')).toBeTruthy();
    expect(screen.queryByText(/Correct Answer/)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Check Answer' }));
    expect(await screen.findByText(/Correct Answer: C\. 10 cm/)).toBeTruthy();
  });

  it('opens every solution the server sends once the paper is submitted', async () => {
    mockKeep.mockImplementation(async () => ({ solutions: [1, 2].map((n) => ({ n, solution: SOLUTION })) }));
    await practise();
    await submit();
    await fireEvent.press(screen.getByRole('button', { name: 'Next question' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'See the Worked Solution' }));
    expect(screen.getByText('AC² = AB² + BC²')).toBeTruthy();
  });

  it('says so when the submitted attempt could not be kept', async () => {
    mockKeep.mockImplementation(async () => {
      throw new Error('offline');
    });
    await practise();
    await submit();
    expect(await screen.findByText('Your result could not be saved to your practice history.')).toBeTruthy();
  });

  it('keeps an unfinished attempt with where the learner was when they leave part-way, and nothing before an answer', async () => {
    const first = await practise();
    await first.unmount();
    expect(mockKeep).not.toHaveBeenCalled();
    const second = await practise();
    await fireEvent.press(screen.getByRole('radio', { name: /^A\. 7 cm/ }));
    await fireEvent.press(screen.getByRole('button', { name: 'Check Answer' }));
    await screen.findByText(/Correct Answer/);
    await second.unmount();
    expect(mockKeep).toHaveBeenCalledWith({ id: 7, answers: { 1: 0 }, completed: false, current: 1, flagged: [], seconds_left: expect.any(Number), mode: 'practice' });
  });

  it('keeps the question they moved to soon after they move, so closing the app outright loses nothing', async () => {
    jest.useFakeTimers();
    mockPlace.mockClear();
    try {
      await practise();
      await fireEvent.press(screen.getByRole('button', { name: 'Next question' }));
      await act(() => jest.advanceTimersByTime(3000));
      // Nothing is answered yet, so there is no sitting to keep a place in.
      expect(mockPlace).not.toHaveBeenCalled();
      await fireEvent.press(screen.getByRole('button', { name: 'Previous question' }));
      await fireEvent.press(screen.getByRole('radio', { name: /^A\. 7 cm/ }));
      await fireEvent.press(screen.getByRole('button', { name: 'Check Answer' }));
      await act(() => jest.advanceTimersByTime(3000));
      await fireEvent.press(screen.getByRole('button', { name: 'Next question' }));
      await act(() => jest.advanceTimersByTime(3000));
      expect(mockPlace).toHaveBeenLastCalledWith({ id: 7, current: 2, flagged: [], seconds_left: expect.any(Number) });
    } finally {
      jest.useRealTimers();
    }
  });

  it('says so when Maple has no practice papers yet', async () => {
    mockPapers = [];
    await draw();
    expect(screen.getByText('No practice papers yet')).toBeTruthy();
  });
});

describe('a timed mock', () => {
  const open = (n: number) => ({ n, solution: SOLUTION });
  beforeEach(() => {
    mockPapers = [{ id: 7 }];
    mockKeep.mockReset();
    mockKeep.mockImplementation(async () => ({ solutions: [open(1), open(2)] }));
    mockAnswer.mockReset();
    mockAnswer.mockImplementation(async ({ n, answer }) => ({ n, ...given(answer), correct: null, solution: null }));
    mockStart.mockClear();
    mockResume = { mode: 'mock', current: 1, answers: {}, written: {}, flagged: [], seconds_left: 600 };
    mockQuery = {};
  });

  it('keeps each choice, lets it change and shows no mark until it is submitted', async () => {
    await draw();
    expect(screen.queryByRole('button', { name: 'Check Answer' })).toBeNull();
    await fireEvent.press(screen.getByRole('radio', { name: /^A\. 7 cm/ }));
    await fireEvent.press(screen.getByRole('radio', { name: /^C\. 10 cm/ }));
    await waitFor(() => expect(mockAnswer).toHaveBeenLastCalledWith({ id: 7, n: 1, answer: 2, mode: 'mock' }));
    expect(screen.getByText('1 of 2 answered')).toBeTruthy();
    expect(screen.getByText('Answer kept. You can change it until you submit.')).toBeTruthy();
    expect(screen.queryByText(/Correct Answer/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'See the Worked Solution' })).toBeNull();

    // Read again after it is submitted, the paper has no sitting left; the page still shows the mock's result.
    mockResume = null;
    await submit();
    expect(mockKeep).toHaveBeenCalledWith(expect.objectContaining({ id: 7, answers: { 1: 2 }, completed: true, mode: 'mock' }));
    expect(await screen.findByText('1 of 2 answered • 1 correct • 0 incorrect')).toBeTruthy();
    expect(screen.getByText(/Correct Answer: C\. 10 cm/)).toBeTruthy();
    expect(screen.getByText('Submitted • 1 / 2 marks')).toBeTruthy();
  });

  // Acceptance audit A46: an answer chosen with no connection showed as kept, was never sent, and was gone on a reload.
  describe('with no connection', () => {
    const offline = async () => {
      throw new Error('offline');
    };
    const waitingNote = '1 answer saved on this device only. Maple sends it when your connection is back.';
    beforeEach(() => mockDevice.clear());
    afterEach(() => jest.useRealTimers());

    it('says the answer is on this device only, and sends it once the connection is back', async () => {
      jest.useFakeTimers();
      mockAnswer.mockImplementationOnce(offline);
      await draw();
      await fireEvent.press(screen.getByRole('radio', { name: /^A\. 7 cm/ }));
      expect(await screen.findByText(waitingNote)).toBeTruthy();
      expect(screen.queryByText('Answer kept. You can change it until you submit.')).toBeNull();

      await act(async () => jest.advanceTimersByTime(5000));
      expect(mockAnswer).toHaveBeenCalledTimes(2);
      expect(mockAnswer).toHaveBeenLastCalledWith({ id: 7, n: 1, answer: 0, mode: 'mock' });
      expect(screen.queryByText(waitingNote)).toBeNull();
      expect(screen.getByText('Answer kept. You can change it until you submit.')).toBeTruthy();
      expect(mockDevice.size).toBe(0);
    });

    it('still has the answer when the page is opened again, and sends it', async () => {
      mockAnswer.mockImplementation(offline);
      mockKeep.mockImplementation(offline);
      const first = await draw();
      await fireEvent.press(screen.getByRole('radio', { name: /^A\. 7 cm/ }));
      await screen.findByText(waitingNote);
      await first.unmount();

      mockAnswer.mockReset();
      mockAnswer.mockImplementation(async ({ n, answer }) => ({ n, ...given(answer), correct: null, solution: null }));
      await draw();
      expect(screen.getByText('1 of 2 answered')).toBeTruthy();
      await waitFor(() => expect(mockAnswer).toHaveBeenCalledWith({ id: 7, n: 1, answer: 0, mode: 'mock' }));
    });

    it('gives a later mock nothing of an earlier one', async () => {
      mockDevice.set('paper.7', { endsAt: Date.now() - 3_600_000, answers: { 1: 0 } });
      await draw();
      expect(screen.getByText('0 of 2 answered')).toBeTruthy();
      expect(mockAnswer).not.toHaveBeenCalled();
    });

    it('hands the paper in once the connection is back', async () => {
      jest.useFakeTimers();
      mockKeep.mockImplementationOnce(offline);
      await draw();
      await fireEvent.press(screen.getByRole('radio', { name: /^C\. 10 cm/ }));
      await submit();
      expect(await screen.findByText(/^Your paper is not handed in yet/)).toBeTruthy();

      await act(async () => jest.advanceTimersByTime(5000));
      expect(mockKeep).toHaveBeenCalledTimes(2);
      expect(screen.queryByText(/^Your paper is not handed in yet/)).toBeNull();
      expect(screen.getByText('Submitted • 1 / 2 marks')).toBeTruthy();
    });

    it('marks only what Maple had in time, and says what came too late', async () => {
      mockAnswer.mockImplementation(offline);
      mockKeep.mockImplementation(async () => ({ solutions: [open(1), open(2)], answers: {} }));
      await draw();
      await fireEvent.press(screen.getByRole('radio', { name: /^C\. 10 cm/ }));
      await submit();
      expect(await screen.findByText('1 answer did not reach Maple before the time ran out, so it was not marked.')).toBeTruthy();
      expect(screen.getByText('Submitted • 0 / 2 marks')).toBeTruthy();
    });
  });

  it('is offered beside practice on every paper', async () => {
    mockResume = null;
    await draw();
    expect(screen.getByRole('button', { name: 'Start practice' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Start timed mock' })).toBeTruthy();
    expect(screen.queryByText('Question 1 of 2')).toBeNull();
    // Fault A58: one of the month's ten free papers is used by the paper that opened.
    expect(mockCountOpened).toHaveBeenLastCalledWith('/learn/paper', 7);
  });

  it('starts on the server\'s clock once chosen', async () => {
    mockResume = null;
    mockQuery = { id: '7' };
    await draw();
    await fireEvent.press(screen.getByRole('button', { name: 'Start timed mock' }));
    expect(mockStart.mock.calls[0][0]).toBe(7);
    expect(screen.getByText('01:30:00')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Check Answer' })).toBeNull();
  });

  describe('on a paper a teacher set to be timed', () => {
    beforeEach(() => {
      mockResume = null;
      mockSet = { sat: false, solutions_open_on: '2027-01-16', assignment: null };
    });
    afterEach(() => {
      mockSet = null;
      mockLabel = 'unclassified';
    });

    it('is the only way to sit it, and says when its solutions open', async () => {
      await draw();
      expect(screen.queryByRole('button', { name: 'Start practice' })).toBeNull();
      expect(screen.getByRole('button', { name: 'Start timed mock' })).toBeTruthy();
      expect(screen.getByText('Your teacher set this paper to be sat once, timed.')).toBeTruthy();
      expect(screen.getByText('Your marks open when you submit, and the solutions on 16 Jan 2027.')).toBeTruthy();
    });

    it('gives the marks on submitting and keeps the solutions back', async () => {
      mockKeep.mockImplementation(async () => ({ solutions: [], correct: 1, solutions_open_on: '2027-01-16' }));
      await draw();
      await fireEvent.press(screen.getByRole('button', { name: 'Start timed mock' }));
      await fireEvent.press(screen.getByRole('radio', { name: /^C\. 10 cm/ }));
      await submit();
      expect(await screen.findByText('Submitted • 1 / 2 marks')).toBeTruthy();
      expect(screen.getByText('Handed in. The solution opens on 16 Jan 2027.')).toBeTruthy();
      expect(screen.queryByText(/Correct Answer/)).toBeNull();
      expect(screen.queryByRole('button', { name: 'See the Worked Solution' })).toBeNull();
    });

    it('is not offered again once sat', async () => {
      mockSet = { sat: true, solutions_open_on: '2027-01-16', assignment: null };
      await draw();
      expect(screen.queryByRole('button', { name: /^Start/ })).toBeNull();
      expect(screen.getByText('You have sat this paper. Its solutions open on 16 Jan 2027, and you can practise it then.')).toBeTruthy();
    });

    it('says a sample paper is one before it opens', async () => {
      mockSet = null;
      mockLabel = 'sample';
      await draw();
      expect(screen.getByText('A sample paper, not an official one. Choose how you want to sit this paper.')).toBeTruthy();
    });
  });
});

// Acceptance audit A48: a teacher couldn't set a timed paper, and nothing took a written answer.
describe('a past paper a teacher set, with a written question', () => {
  const WRITTEN = { ...mockPaper.questions[1], kind: 'written' as const, marks: 4, options: [], text: 'Find the selling price.' };
  const GUIDE = [{ says: 'Finds the cost', marks: 1 }, { says: 'Adds the profit', marks: 3 }];
  // The page leaves the year out of a date in the year it is read.
  const THE_DAY = `Sat 2 Jan${new Date().getFullYear() === 2027 ? '' : ' 2027'}`;
  const work = { id: 5, title: 'Profit paper', opens_at: '2027-01-02T06:00:00Z', closes_at: '2027-01-02T10:00:00Z', timed: true, open: true, sat: false };
  const setIt = (change: Partial<typeof work> = {}) => {
    mockSet = { sat: false, solutions_open_on: '2027-01-02', assignment: { ...work, ...change } };
  };
  beforeEach(() => {
    mockDevice.clear();
    mockPapers = [{ id: 7 }];
    mockQuery = {};
    mockResume = null;
    mockQuestions = [mockPaper.questions[0], WRITTEN];
    mockKeep.mockReset();
    mockKeep.mockImplementation(async () => ({ solutions: [], correct: 1, solutions_open_on: '2027-01-02' }));
    mockAnswer.mockReset();
    mockAnswer.mockImplementation(async ({ n, answer }) => ({ n, ...given(answer), correct: null, solution: null }));
    mockStart.mockClear();
  });
  afterEach(() => {
    mockSet = null;
    mockQuestions = mockPaper.questions;
    jest.useRealTimers();
  });

  it('says when it opens, and can\'t be started before', async () => {
    setIt({ open: false });
    await draw();
    expect(screen.getByText(`Your teacher set this paper to be sat once. It opens at ${THE_DAY}, 9:00 AM and closes at ${THE_DAY}, 1:00 PM.`)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Start/ })).toBeNull();
  });

  it('is sat in the paper\'s own minutes where it is timed, and by its closing time where it isn\'t', async () => {
    setIt();
    const timed = await draw();
    expect(screen.getByText('2 questions in 90 minutes, like the exam.')).toBeTruthy();
    expect(screen.getByText(`Your teacher marks what you write, then sends your result. The solutions open at ${THE_DAY}, 1:00 PM.`)).toBeTruthy();
    await timed.unmount();
    setIt({ timed: false });
    await draw();
    expect(screen.getByText(`2 questions. Hand it in before ${THE_DAY}, 1:00 PM.`)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Start the paper' })).toBeTruthy();
  });

  it('takes the written answer, hands it in and says who marks it', async () => {
    jest.useFakeTimers();
    setIt();
    await draw();
    await fireEvent.press(screen.getByRole('button', { name: 'Start timed mock' }));
    await fireEvent.press(screen.getByRole('radio', { name: /^C\. 10 cm/ }));
    await fireEvent.press(screen.getByRole('button', { name: 'Next question' }));
    expect(screen.getByText('4 marks')).toBeTruthy();
    expect(screen.queryByRole('radio')).toBeNull();
    await fireEvent.changeText(screen.getByLabelText('Your answer'), 'Cost = 48');
    await fireEvent.changeText(screen.getByLabelText('Your answer'), 'Cost = 48,000');
    expect(mockAnswer).not.toHaveBeenCalledWith(expect.objectContaining({ n: 2 }));
    await act(async () => jest.advanceTimersByTime(3000));
    const sent = mockAnswer.mock.calls.filter(([a]) => a.n === 2);
    expect(sent).toEqual([[{ id: 7, n: 2, answer: 'Cost = 48,000', mode: 'mock' }]]);
    expect(screen.getByText('2 of 2 answered')).toBeTruthy();

    await submit();
    expect(mockKeep).toHaveBeenCalledWith(expect.objectContaining({ answers: { 1: 2, 2: 'Cost = 48,000' }, completed: true, mode: 'mock' }));
    expect(await screen.findByText('You got 1 of the 1 multiple-choice questions right. Your teacher marks what you wrote, then sends your result.')).toBeTruthy();
    expect(screen.getByText(`Handed in. Your teacher marks this answer. The solution opens at ${THE_DAY}, 1:00 PM.`)).toBeTruthy();
    expect(screen.getByLabelText('Your answer').props.editable).toBe(false);
  });

  it('opens the marking guide in practice once an answer is written', async () => {
    mockAnswer.mockImplementation(async ({ n, answer }) => ({ n, ...given(answer), correct: null, solution: { ...SOLUTION, answer: 0, guide: GUIDE as never[] } }));
    mockQuestions = [WRITTEN, mockPaper.questions[0]].map((q, i) => ({ ...q, n: i + 1 }));
    await practise();
    expect(screen.getByRole('button', { name: 'See the Marking Guide' }).props.accessibilityState.disabled).toBe(true);
    await fireEvent.changeText(screen.getByLabelText('Your answer'), 'Cost = 48,000');
    await fireEvent.press(screen.getByRole('button', { name: 'See the Marking Guide' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'See the Worked Solution' }));
    await fireEvent.press(screen.getByRole('tab', { name: 'Marking Scheme' }));
    expect(screen.getByText('Finds the cost')).toBeTruthy();
    expect(screen.getByText('Compare your answer with the marking scheme and see which marks you earned.')).toBeTruthy();
  });
});

describe('a paper the learner’s plan doesn’t open', () => {
  it('says why and asks again how the learner stands', async () => {
    mockRefused = true;
    await draw();
    expect(screen.getByText('You’ve opened your 3 free papers this month.')).toBeTruthy();
    expect(mockRecheck).toHaveBeenLastCalledWith(true);
    mockRefused = false;
  });
});

describe('before a paper is handed in (audit A40)', () => {
  beforeEach(() => {
    mockDevice.clear();
    mockPapers = [{ id: 7 }];
    mockQuery = {};
    mockResume = { mode: 'mock', current: 2, answers: {}, written: {}, flagged: [], seconds_left: 1100 };
    mockKeep.mockReset();
    mockKeep.mockImplementation(async () => ({ solutions: [] }));
    mockAnswer.mockReset();
    mockAnswer.mockImplementation(async ({ n, answer }) => ({ n, ...given(answer), correct: null, solution: null }));
  });
  afterEach(() => {
    mockSet = null;
  });

  it('names the questions with no answer and offers the first of them, on a paper sat once', async () => {
    mockSet = { sat: false, solutions_open_on: '2027-01-16', assignment: null };
    await draw();
    await fireEvent.press(screen.getByRole('button', { name: 'Submit Section' }));
    expect(screen.getByText('Hand in this paper?')).toBeTruthy();
    expect(screen.getByText('You have 18 minutes left. This is your only try at this timed paper.')).toBeTruthy();
    expect(screen.getByText('2 of 2 questions have no answer: 1 and 2.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Go to question 1' }));
    expect(screen.getByText('Question 1 of 2')).toBeTruthy();
    expect(mockKeep).not.toHaveBeenCalled();
    expect(screen.queryByText('Hand in this paper?')).toBeNull();
  });

  it('still asks once every question is answered, and goes back or hands in', async () => {
    mockResume = { mode: 'mock', current: 1, answers: { 1: 2, 2: 0 }, written: {}, flagged: [], seconds_left: 1100 };
    await draw();
    await fireEvent.press(screen.getByRole('button', { name: 'Submit Section' }));
    expect(screen.getByText('You have 18 minutes left. You can’t change your answers after this.')).toBeTruthy();
    expect(screen.queryByText(/no answer/)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Go back to my answers' }));
    expect(mockKeep).not.toHaveBeenCalled();
    await submit();
    expect(mockKeep).toHaveBeenCalledTimes(1);
  });
});

describe('a sitting that is over (audit A45)', () => {
  const attempt = { id: 12, paper_id: 7, mode: 'mock' as const, title: 'UCE Mathematics 2023 – P1', answered: 1, correct: 1, total: 2, percent: 50, completed: true, at: '2026-12-31T05:09:00', score: 1, out_of: 2, written: 0, to_mark: false, withdrawn: false, withdrawn_at: null };
  const solved = mockPaper.questions.map((q) => ({ ...q, solution: SOLUTION }));
  beforeEach(() => {
    mockQuery = { id: '7', attempt: '12' };
    mockSat = { paper: { ...mockPaper, questions: solved }, attempt, answers: { 1: 2 }, written: {}, solutions_open_on: null };
    mockResume = null;
    mockKeep.mockReset();
    mockPlace.mockClear();
  });
  afterEach(() => {
    mockQuery = {};
  });

  it('opens with the answers, the marks and the worked steps, and keeps nothing new', async () => {
    const drawn = await draw();
    expect(screen.getByText('Submitted • 1 of 2 marks')).toBeTruthy();
    expect(screen.getByText(/Correct Answer: C\. 10 cm/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'See the Worked Solution' }));
    expect(screen.getByText('AC² = AB² + BC²')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Next question' }));
    expect(screen.getByText('Not answered.')).toBeTruthy();
    await drawn.unmount();
    expect(mockKeep).not.toHaveBeenCalled();
  });

  it('shows the answers left on a withdrawn paper without marking them', async () => {
    mockSat = { ...mockSat!, paper: mockPaper, attempt: { ...attempt, completed: false, correct: null, percent: null, score: null, out_of: null, withdrawn: true } };
    await draw();
    expect(screen.getByText('Not submitted')).toBeTruthy();
    expect(screen.getByText('Your answer is kept.')).toBeTruthy();
    expect(screen.queryByText(/Correct Answer/)).toBeNull();
  });

  it('keeps a flag of a timed mock as it is put', async () => {
    mockQuery = {};
    mockSat = undefined;
    mockResume = { mode: 'mock', current: 1, answers: {}, written: {}, flagged: [], seconds_left: 600 };
    await draw();
    expect(mockPlace).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('switch'));
    expect(mockPlace).toHaveBeenCalledWith({ id: 7, current: 1, flagged: [1] });
  });
});
