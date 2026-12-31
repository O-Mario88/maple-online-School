/** A teacher marks a past paper's written answers one by one, then sends the result (acceptance audit PP09). */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

const mockApi = { GET: jest.fn(), POST: jest.fn(), PUT: jest.fn() };
jest.mock('@/lib/api/client', () => ({
  get api() {
    return mockApi;
  },
  API_URL: 'http://api.test',
}));

// eslint-disable-next-line import/first -- load after the mocks
import { PaperMarking, PaperStudentView } from './PaperMarking';
// eslint-disable-next-line import/first -- load after the mocks
import type { PaperSheet } from './paper-marks';

const WORK = { id: 680, studentName: 'Sarah Nambi', submittedAt: '2027-01-02T08:24:00Z' };
const guide = [{ says: 'Finds the total cost, 48,000', marks: 1 }, { says: 'Finds 25% of the cost', marks: 2 }];
const asked = (n: number) => ({ n, question: `What is question ${n}?`, figure_url: null, figure_label: '', answer: `Answer ${n}`, guide, out_of: 3, awards: null });
const SHEET: PaperSheet = { name: 'UCE Mathematics 2025, Paper 1', maple_marks: 52, teacher_marks: 0, left_marks: 6, total_marks: 58, to_mark: 2, answers: [asked(11), asked(12)], sent_score: null, changed: false, version: 0, feedback: 'Good.' };

let held: PaperSheet;
beforeEach(() => {
  jest.clearAllMocks();
  held = SHEET;
  mockApi.GET.mockImplementation(async () => ({ data: held }));
  mockApi.PUT.mockImplementation(async (_: string, { params, body }) => {
    const answers = held.answers.map((a) => (a.n === params.path.n ? { ...a, awards: body.awards } : a));
    const to = answers.filter((a) => !a.awards).length;
    const given = answers.flatMap((a) => a.awards ?? []).reduce((sum, m) => sum + m, 0);
    held = { ...held, answers, to_mark: to, left_marks: to * 3, teacher_marks: given, changed: held.sent_score !== null && held.sent_score !== held.maple_marks + given };
    return { data: held };
  });
  mockApi.POST.mockImplementation(async () => {
    held = { ...held, sent_score: held.maple_marks + held.teacher_marks, changed: false, version: held.version + 1 };
    return { data: { submission_id: 680, version: held.version } };
  });
});

const open = async (view = <PaperMarking work={WORK} onSending={() => undefined} />) => {
  await render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}>{view}</QueryClientProvider>);
  await waitFor(() => expect(screen.queryByLabelText('Opening the paper')).toBeNull());
};
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const off = (name: string | RegExp) => button(name).props.accessibilityState?.disabled === true;
const press = async (name: string | RegExp) => {
  await fireEvent.press(button(name));
  await settle();
};
const markFully = async () => {
  await press('More marks: Finds the total cost, 48,000');
  await press('More marks: Finds 25% of the cost');
  await press('More marks: Finds 25% of the cost');
};

it('marks each answer against its guide, then sends the total', async () => {
  await open();
  expect(screen.getByText('UCE Mathematics 2025, Paper 1 · handed in Sat, 2 Jan, 11:24 AM')).toBeTruthy();
  expect(screen.getByText('2 answers to mark')).toBeTruthy();
  expect(off('Save and next answer')).toBe(true);
  expect(off('Send result to Sarah')).toBe(true);
  await markFully();
  await press('Save and next answer');
  expect(mockApi.PUT.mock.calls[0][1]).toEqual({ params: { path: { id: 680, n: 11 } }, body: { awards: [1, 2] } });
  expect(screen.getByText('What is question 12?')).toBeTruthy();
  expect(screen.getByText('52 marked by Maple, 3 by you. 3 marks are still to give.')).toBeTruthy();
  await press('More marks: Finds the total cost, 48,000');
  await press('Fewer marks: Finds 25% of the cost');
  await press('Save marks');
  await press('Send result to Sarah');
  expect(mockApi.POST.mock.calls[0][1]).toMatchObject({ params: { path: { id: 680 } }, body: { feedback: 'Good.', version: 0 } });
  expect(off('Result sent')).toBe(true);
});

it('corrects a result already sent only with a reason', async () => {
  held = { ...SHEET, answers: SHEET.answers.map((a) => ({ ...a, awards: [1, 1] })), to_mark: 0, left_marks: 0, teacher_marks: 4, sent_score: 56, version: 1 };
  await open();
  expect(off('Result sent')).toBe(true);
  await press('More marks: Finds 25% of the cost');
  await press('Save marks');
  expect(off('Send the corrected result')).toBe(true);
  expect(screen.getByText('Sarah still has 56 / 58.')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText(/Why the mark changed/), 'I missed the percentage.');
  await press('Send the corrected result');
  expect(mockApi.POST.mock.calls[0][1].body).toEqual({ feedback: 'Good.', version: 1, reason: 'I missed the percentage.' });
});

it('keeps the marks on the page when they can’t be saved, with the reason', async () => {
  mockApi.PUT.mockResolvedValueOnce({ error: { detail: 'You no longer teach this class.' } });
  await open();
  await markFully();
  await press('Save and next answer');
  expect(screen.getByText('You no longer teach this class.')).toBeTruthy();
  expect(screen.getByText('2 / 2')).toBeTruthy();
});

it('asks for no marks where nothing was written', async () => {
  held = { ...SHEET, answers: [{ ...asked(11), answer: '' }], to_mark: 0, left_marks: 0 };
  await open();
  expect(screen.getByText('Nothing was written for this question.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /^More marks/ })).toBeNull();
  expect(off('Send result to Sarah')).toBe(false);
});

it('shows what the learner has', async () => {
  await open(<PaperStudentView work={WORK} />);
  expect(screen.getByText('No result sent yet')).toBeTruthy();
  expect(screen.getByText('Multiple choice')).toBeTruthy();
});
