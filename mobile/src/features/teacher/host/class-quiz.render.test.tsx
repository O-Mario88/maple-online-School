/** The Pulse Quiz card and its sheet on a real class's questions. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import type { ClassQuestion, ClassQuestions } from './class-questions-api';
import { useClassQuiz } from './ClassQuiz';

jest.mock('@/lib/toast', () => ({ toast: jest.fn() }));
const { toast } = jest.requireMock<{ toast: jest.Mock }>('@/lib/toast');
let mockData: ClassQuestions;
const mockActions = { ask: jest.fn(), open: jest.fn(), close: jest.fn(), remove: jest.fn(), share: jest.fn() };
jest.mock('./class-questions-api', () => ({
  useClassQuestions: () => ({ data: mockData, isError: false, dataUpdatedAt: Date.now() }),
  useQuestionActions: () => mockActions,
}));

const q = (over: Partial<ClassQuestion>): ClassQuestion => ({
  id: 5, kind: 'vote', question: 'Which has roots 2 and 3?', options: ['x² + 5x + 6', 'x² − 5x + 6'], correct: 1, state: 'draft', closes_in: null, answered: 0, totals: [], answers: [], ...over,
});
const wrote = (learner: number, name: string, answer: string, shared = false) => ({ learner, name, choice: null, answer, shared });
function Card() {
  return useClassQuiz(7)?.body;
}
const show = async (...questions: ClassQuestion[]) => {
  mockData = { learners: 24, questions };
  await render(<Card />);
};
const press = (name: string) => act(async () => { await fireEvent.press(screen.getByText(name)); });

beforeEach(() => {
  jest.clearAllMocks();
  Object.values(mockActions).forEach((f) => f.mockResolvedValue(undefined));
});

it('launches the next vote for fifteen seconds', async () => {
  await show(q({}));
  await press('Launch to Class (15s)');
  expect(mockActions.open).toHaveBeenCalledWith(5, 15);
});

it('says how many have voted, and never what, while the vote is open', async () => {
  await show(q({ state: 'open', closes_in: 12, answered: 9 }));
  expect(screen.getByText('9 of 24 answered')).toBeTruthy();
  expect(screen.getByText('Live in Class (12s)...')).toBeTruthy();
  await press('Live in Class (12s)...');
  expect(mockActions.close).not.toHaveBeenCalled();
});

it('closes a problem that waits for the teacher', async () => {
  await show(q({ kind: 'compare', options: [], correct: null, state: 'open' }));
  await press('Close It');
  expect(mockActions.close).toHaveBeenCalledWith(5);
});

it('writes a question, says what is missing first, and clears the form once saved', async () => {
  await show();
  await press('Class Questions');
  await press('Save Question');
  expect(toast).toHaveBeenLastCalledWith('Write the question.');
  await press('End Task');
  await fireEvent.changeText(screen.getByLabelText('Question'), 'What is still unclear?');
  await press('Save Question');
  expect(mockActions.ask).toHaveBeenCalledWith({ kind: 'exit', question: 'What is still unclear?' });
  expect(screen.getByLabelText('Question').props.value).toBe('');
});

it('keeps what was written when it could not be saved', async () => {
  mockActions.ask.mockResolvedValue('A class has up to 12 questions.');
  await show();
  await press('Class Questions');
  await press('End Task');
  await fireEvent.changeText(screen.getByLabelText('Question'), 'What is still unclear?');
  await press('Save Question');
  expect(toast).toHaveBeenLastCalledWith('A class has up to 12 questions.');
  expect(screen.getByLabelText('Question').props.value).toBe('What is still unclear?');
});

it('shows a closed problem’s solutions to the class one by one', async () => {
  await show(q({ kind: 'compare', options: [], correct: null, state: 'closed', answered: 2, answers: [wrote(1, 'Amina', '(x + 3)(x + 4)', true), wrote(2, 'Joel', 'x = 3, 4')] }));
  await press('Class Questions');
  await fireEvent.press(screen.getByLabelText('Show the solution by Joel'));
  expect(mockActions.share).toHaveBeenLastCalledWith(5, [1, 2]);
  await fireEvent.press(screen.getByLabelText('Stop showing the solution by Amina'));
  expect(mockActions.share).toHaveBeenLastCalledWith(5, []);
});

it('keeps a vote on the card once it closes, with its totals, until the teacher moves on', async () => {
  const next = q({ id: 6, question: 'Which is largest?' });
  await show(q({ state: 'open', closes_in: 1, answered: 3 }), next);
  mockData = { learners: 24, questions: [q({ state: 'closed', answered: 3, totals: [1, 2] }), next] };
  await screen.rerender(<Card />);
  expect(screen.getByText('Which has roots 2 and 3?')).toBeTruthy();
  expect(screen.getByText('2 votes')).toBeTruthy();
  await press('Next Question');
  expect(screen.getByText('Which is largest?')).toBeTruthy();
});
