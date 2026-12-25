/** The sheet in which a teacher writes the questions in a class's recording and reads learners' answers. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import type { LessonVideoPrompts } from './video-questions';
import { VideoQuestions } from './VideoQuestions';

jest.mock('@/lib/toast', () => ({ toast: jest.fn() }));
const { toast } = jest.requireMock<{ toast: jest.Mock }>('@/lib/toast');
const mockSave = jest.fn();
let mockData: LessonVideoPrompts;
jest.mock('./video-questions-api', () => ({
  useVideoQuestions: () => ({ data: mockData, isPending: false, isError: false, refetch: jest.fn() }),
  useSaveVideoQuestions: () => mockSave,
}));

const prompt = (over: Partial<LessonVideoPrompts['prompts'][number]> = {}) => ({
  id: 4, at: 100, kind: 'predict' as const, prompt: 'What comes next?', note: 'We square it.', caption: 'Halve the ten.', moved: false, left: 0, replies: [], ...over,
});
const open = async () => {
  await render(<VideoQuestions lesson={9} />);
  await fireEvent.press(screen.getByText('Questions in This Video'));
};
const press = (name: string) => act(async () => { await fireEvent.press(screen.getByText(name)); });

beforeEach(() => {
  jest.clearAllMocks();
  mockSave.mockResolvedValue(undefined);
  mockData = { recording: 7, seconds: 600, prompts: [], earlier: [] };
});

it('saves a new question at its moment, and says what is missing before sending', async () => {
  await open();
  await press('Add a Question');
  await press('Save Questions');
  expect(toast).toHaveBeenLastCalledWith('Write each question.');
  expect(mockSave).not.toHaveBeenCalled();
  await fireEvent.changeText(screen.getByLabelText('Moment'), '4:30');
  await fireEvent.changeText(screen.getByLabelText('Question'), 'What do we add?');
  await press('Takeaway');
  await press('Save Questions');
  expect(mockSave).toHaveBeenCalledWith({ recording: 7, prompts: [{ at: 270, kind: 'takeaway', prompt: 'What do we add?', note: '' }] });
  expect(toast).toHaveBeenLastCalledWith('Questions saved.');
});

it('keeps what was written when the sheet is closed before saving', async () => {
  await open();
  await press('Add a Question');
  await fireEvent.changeText(screen.getByLabelText('Question'), 'What do we add?');
  await fireEvent.press(screen.getByLabelText('Close'));
  await press('Questions in This Video');
  expect(screen.getByLabelText('Question').props.value).toBe('What do we add?');
});

it('shows the answers, and holds the words learners answered', async () => {
  mockData = { ...mockData, prompts: [prompt({ left: 2, replies: [{ learner: 1, name: 'Amina Nakato', reply: 'Add 25', replied_at: '2026-12-25T08:00:00Z' }] })] };
  await open();
  expect(screen.getByText('1 answered · 2 left it')).toBeTruthy();
  expect(screen.getByText('Add 25')).toBeTruthy();
  expect(screen.queryByLabelText('Question')).toBeNull();
  expect(screen.getByLabelText('Your note').props.value).toBe('We square it.');
});

it("offers an earlier recording's questions to be placed again", async () => {
  mockData = { ...mockData, earlier: [prompt()] };
  await open();
  await press('Bring Them Over');
  await press('Save Questions');
  expect(mockSave).toHaveBeenCalledWith({ recording: 7, prompts: [{ at: 100, kind: 'predict', prompt: 'What comes next?', note: 'We square it.' }] });
});

it("stays open with the API's own words when it refuses", async () => {
  mockSave.mockResolvedValue('This lesson has a newer recording.');
  mockData = { ...mockData, prompts: [prompt()] };
  await open();
  await press('Save Questions');
  expect(toast).toHaveBeenLastCalledWith('This lesson has a newer recording.');
  expect(screen.getByLabelText('Question').props.value).toBe('What comes next?');
});

it('has nothing to write in before the class is recorded', async () => {
  mockData = { recording: null, seconds: 0, prompts: [], earlier: [] };
  await open();
  expect(screen.getByText('Questions go in once this class has a recording.')).toBeTruthy();
  expect(screen.queryByText('Save Questions')).toBeNull();
});
