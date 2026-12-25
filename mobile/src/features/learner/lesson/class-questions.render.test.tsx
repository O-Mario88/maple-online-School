/** What a live class is asked, on the learner's lesson page: they answer first, and see the class only once it closes. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import type { ClassQuestion } from './class-questions-api';
import { useClassPanels } from './ClassQuestions';

jest.mock('@/lib/toast', () => ({ toast: jest.fn() }));
const { toast } = jest.requireMock<{ toast: jest.Mock }>('@/lib/toast');
const mockAnswer = jest.fn();
let mockAsked: ClassQuestion[];
jest.mock('./class-questions-api', () => ({
  ...jest.requireActual<object>('./class-questions-api'),
  useClassQuestions: () => ({ data: mockAsked, dataUpdatedAt: Date.now() }),
  useAnswerClass: () => mockAnswer,
}));
jest.mock('@/lib/api/client', () => ({ api: {} }));

const { inSession, isWaiting } = jest.requireActual<typeof import('./class-questions-api')>('./class-questions-api');
const q = (over: Partial<ClassQuestion>): ClassQuestion => ({
  id: 5, kind: 'vote', question: 'Which has roots 2 and 3?', options: ['Plus', 'Minus'], open: true, closes_in: null, mine: null, totals: null, correct: null, solutions: [], ...over,
});
function Panels() {
  const { now, before } = useClassPanels(9, null);
  return (
    <>
      {now}
      {before}
    </>
  );
}
const show = async (...asked: ClassQuestion[]) => {
  mockAsked = asked;
  await render(<Panels />);
};
const press = (name: string) => act(async () => { await fireEvent.press(screen.getByText(name)); });

beforeEach(() => {
  jest.clearAllMocks();
  mockAnswer.mockResolvedValue(undefined);
});

it('draws nothing until the teacher asks', async () => {
  await show();
  expect(screen.queryByText('From your live class')).toBeNull();
});

it('sends a vote at once and says it can change', async () => {
  await show(q({ closes_in: 15 }));
  expect(screen.getByText('15 seconds left')).toBeTruthy();
  await act(async () => { await fireEvent.press(screen.getByRole('radio', { name: 'Minus' })); });
  expect(mockAnswer).toHaveBeenCalledWith(5, { choice: 1 });
  mockAsked = [q({ mine: { choice: 1, text: '' } })];
  await screen.rerender(<Panels />);
  expect(screen.getByRole('radio', { name: 'Minus' }).props.accessibilityState.checked).toBe(true);
  expect(screen.getByText('Your vote is in. You can change it until your teacher closes the vote.')).toBeTruthy();
});

it('keeps what was written when it could not be sent', async () => {
  mockAnswer.mockRejectedValue(new Error('Your teacher has closed this question.'));
  await show(q({ kind: 'compare', options: [] }));
  await fireEvent.changeText(screen.getByLabelText('Which has roots 2 and 3?'), ' (x + 3) ');
  await press('Send My Answer');
  expect(mockAnswer).toHaveBeenCalledWith(5, { text: '(x + 3)' });
  expect(toast).toHaveBeenCalledWith('Your teacher has closed this question.');
  expect(screen.getByLabelText('Which has roots 2 and 3?').props.value).toBe(' (x + 3) ');
});

it('shows the class’s votes and the shown solutions once closed', async () => {
  await show(
    q({ open: false, totals: [1, 3], correct: 1, mine: { choice: 0, text: '' } }),
    q({ id: 6, kind: 'compare', question: 'Factorise it.', options: [], open: false, solutions: ['(x + 3)(x + 4)'] }),
  );
  expect(screen.getByText('3 of 4')).toBeTruthy();
  expect(screen.getByText('Right answer')).toBeTruthy();
  expect(screen.getByText('Your vote')).toBeTruthy();
  expect(screen.getByText('(x + 3)(x + 4)')).toBeTruthy();
  expect(screen.getByText("You didn't answer this one.")).toBeTruthy();
});

it('says so when too few voted to show how', async () => {
  await show(q({ open: false, mine: { choice: 0, text: '' } }));
  expect(screen.getByText('Too few of the class voted to show how.')).toBeTruthy();
});

it('asks for new questions only around the class, or while one is waiting', () => {
  const start = '2026-12-25T10:00:00Z';
  const at = (iso: string) => inSession(start, Date.parse(iso));
  expect([at('2026-12-25T09:40:00Z'), at('2026-12-25T09:50:00Z'), at('2026-12-25T11:00:00Z'), at('2026-12-26T10:00:00Z')]).toEqual([false, true, true, false]);
  expect(inSession(null, Date.now())).toBe(false);
  expect(isWaiting([q({ kind: 'exit' }), q({ open: false })])).toBe(false);
  expect(isWaiting([q({})])).toBe(true);
});
