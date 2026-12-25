/**
 * The questions card in a book: a learner meets a question at the last of its pages and may look back, answer or leave
 * it; a teacher reading the book writes them for a class of theirs, and checks them again after its file is replaced.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import type { ReaderQuestion } from './book-questions';
import { BookQuestions } from './BookQuestions';

let mockLearner = true;
let mockQuestions: ReaderQuestion[] = [];
let mockSaved = { edition: 'abc', questions: [] as unknown[] };
const mockAnswer = jest.fn();
const mockSave = jest.fn();

jest.mock('@/lib/toast', () => ({ toast: jest.fn() }));
jest.mock('@/lib/access/use-role', () => ({ useIsLearnerAccount: () => mockLearner }));
jest.mock('@/lib/auth/auth-context', () => ({ useMe: () => ({ data: { id: 7 } }) }));
jest.mock('@/lib/school/queries', () => ({
  useClasses: () => ({ data: mockClasses }),
}));
const CLASSES = [{ id: 49, title: 'Biology', class_level_name: 'Senior 1', teacher: 7 }, { id: 50, title: 'Chemistry', class_level_name: 'Senior 1', teacher: 8 }];
let mockClasses = CLASSES;
jest.mock('./book-questions-api', () => ({
  useReaderQuestions: () => ({ questions: mockQuestions, answer: mockAnswer }),
  useClassQuestions: () => ({ isPending: false, data: mockSaved }),
  useSaveClassQuestions: () => mockSave,
}));
const { toast } = jest.requireMock<{ toast: jest.Mock }>('@/lib/toast');

const q = (over: Partial<ReaderQuestion> = {}): ReaderQuestion => ({ id: 1, class_title: 'Biology', from_page: 12, to_page: 14, quote: 'Topsoil forms slowly.', question: 'Why does bare soil wash away?', answer: '', skipped: false, ...over });
const onGo = jest.fn();
const card = (page: number, pages = 30) => <BookQuestions item="b1" title="Our Environment" level="Senior 1" page={page} pages={pages} onGo={onGo} />;

beforeEach(() => {
  jest.clearAllMocks();
  mockLearner = true;
  mockClasses = CLASSES;
  mockQuestions = [q()];
  mockSaved = { edition: 'abc', questions: [] };
  mockAnswer.mockResolvedValue(undefined);
  mockSave.mockResolvedValue(undefined);
});

describe('a learner reading', () => {
  it('meets a question at the last of its pages, and keeps it while they look back', async () => {
    await render(card(12));
    expect(screen.getByText('Your teacher asks 1 question in this book. It comes at page 14.')).toBeTruthy();
    expect(screen.queryByLabelText('Why does bare soil wash away?')).toBeNull();
    await screen.rerender(card(14));
    expect(screen.getByText('Pages 12–14: “Topsoil forms slowly.”')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Why does bare soil wash away?'), 'No roots');
    await fireEvent.press(screen.getByLabelText('Look back at page 12'));
    expect(onGo).toHaveBeenCalledWith(12);
    await screen.rerender(card(12));
    expect(screen.getByLabelText('Why does bare soil wash away?').props.value).toBe('No roots');
    await fireEvent.press(screen.getByText('Keep My Answer'));
    expect(mockAnswer).toHaveBeenCalledWith(1, 'No roots');
  });

  it('is not stopped by a question on pages they jumped over, but finds it in the list', async () => {
    await render(card(2));
    await screen.rerender(card(25));
    expect(screen.queryByText('Leave It')).toBeNull();
    await fireEvent.press(screen.getByLabelText('Open the questions'));
    await fireEvent.press(screen.getByLabelText('Answer: Why does bare soil wash away?'));
    expect(screen.getByText('Leave It')).toBeTruthy();
  });

  it('reads the teacher’s note beside an answer they gave', async () => {
    mockQuestions = [q({ answer: 'No roots', note: 'Roots hold soil.' })];
    await render(card(14));
    expect(screen.getByText('You have answered every question in this book.')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Open the questions'));
    expect(screen.getByText('Roots hold soil.')).toBeTruthy();
  });

  it('keeps what they wrote when it could not be saved, and may leave a question', async () => {
    mockAnswer.mockRejectedValueOnce(new Error('No connection.'));
    await render(card(14));
    await fireEvent.changeText(screen.getByLabelText('Why does bare soil wash away?'), 'No roots');
    await act(async () => {
      await fireEvent.press(screen.getByText('Keep My Answer'));
    });
    expect(toast).toHaveBeenCalledWith('No connection.');
    expect(screen.getByLabelText('Why does bare soil wash away?').props.value).toBe('No roots');
    await act(async () => {
      await fireEvent.press(screen.getByText('Leave It'));
    });
    expect(mockAnswer).toHaveBeenLastCalledWith(1, '');
    expect(screen.queryByText('Leave It')).toBeNull();
  });

  it('sees nothing in a book without questions, or before it opens', async () => {
    await render(card(14, 0));
    expect(screen.toJSON()).toBeNull();
    mockQuestions = [];
    await screen.rerender(card(14));
    expect(screen.toJSON()).toBeNull();
  });
});

describe('a teacher reading', () => {
  beforeEach(() => {
    mockLearner = false;
  });

  it('writes a question for a class of theirs, starting at the page they are on', async () => {
    await render(card(9));
    await fireEvent.press(screen.getByText('Class Questions'));
    expect(screen.getByText('Biology, Senior 1')).toBeTruthy();
    expect(screen.queryByText('Chemistry, Senior 1')).toBeNull();
    await fireEvent.press(screen.getByText('Add a Question'));
    expect(screen.getByLabelText('Pages').props.value).toBe('9');
    await fireEvent.changeText(screen.getByLabelText('Question'), 'What would you plant first?');
    await act(async () => {
      await fireEvent.press(screen.getByText('Save Questions'));
    });
    expect(mockSave).toHaveBeenCalledWith({ edition: 'abc', questions: [{ from_page: 9, to_page: 9, quote: '', question: 'What would you plant first?', note: '', checked: false }] });
    expect(toast).toHaveBeenCalledWith('Questions saved.');
  });

  it('starts on a class at the book’s level, whatever order their classes come in', async () => {
    mockClasses = [{ id: 40, title: 'Science', class_level_name: 'P4', teacher: 7 }, { id: 41, title: 'Biology', class_level_name: 'S1', teacher: 7 }];
    await render(card(9));
    await fireEvent.press(screen.getByText('Class Questions'));
    expect(screen.getByRole('button', { name: 'Biology, S1', selected: true })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Science, P4', selected: false })).toBeTruthy();
  });

  it('checks a question’s pages again after the book’s file is replaced', async () => {
    mockSaved = { edition: 'new', questions: [{ id: 3, from_page: 12, to_page: 14, quote: '', question: 'Why?', note: '', to_check: true, left: 1, answers: [{ learner: 5, name: 'Amina', answer: 'Rain', answered_at: '2026-12-25T08:00:00Z' }] }] };
    await render(card(9));
    await fireEvent.press(screen.getByText('Class Questions'));
    expect(screen.getByText('1 answered · 1 left it')).toBeTruthy();
    expect(screen.queryByLabelText('Question')).toBeNull();
    await fireEvent.press(screen.getByLabelText('The pages of question 1 are right'));
    await act(async () => {
      await fireEvent.press(screen.getByText('Save Questions'));
    });
    expect(mockSave.mock.calls[0][0].questions[0]).toMatchObject({ id: 3, checked: true });
  });
});
