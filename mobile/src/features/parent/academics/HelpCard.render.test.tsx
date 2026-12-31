import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { HelpCard } from './HelpCard';

const mockGet = jest.fn();
const mockPost = jest.fn();
jest.mock('@/lib/api/client', () => ({ api: { GET: (...a: unknown[]) => mockGet(...a), POST: (...a: unknown[]) => mockPost(...a) } }));
jest.mock('@/lib/toast', () => ({ toast: jest.fn() }));

const ACT = '/api/v1/parent/children/{id}/study-support/{rec}/{action}/';
const item = (id: number, skill: string, actions: unknown[] = []) => ({
  id, subject: 'Mathematics', skill, outcome: '', objective: '', done_when: '', resource_kind: 'exercise', resource_title: 'An exercise', effort_minutes: 10, due_on: '2030-01-01', required: true,
  home_action: `Talk about ${skill}.`, fallback: '', state: 'assigned', teacher: 'Tessa Nakimuli', actions, choices: [],
});
const answer = (...results: unknown[]) => mockGet.mockResolvedValue({ data: { child: 'Liam Okello', results } });
const draw = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { gcTime: 0 } } })}>
      <HelpCard child={{ learnerId: 5, name: 'Liam Okello' }} />
    </QueryClientProvider>,
  );

beforeEach(() => {
  mockGet.mockReset();
  mockPost.mockReset().mockResolvedValue({ data: { saved: true } });
});

describe('how you can help', () => {
  it('shows what the teachers set and tells them the family helped', async () => {
    answer(item(7, 'profit'));
    await draw();
    expect(await screen.findByText('How you can help Liam this week')).toBeTruthy();
    expect(screen.getByText('Talk about profit.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'We did this: Mathematics: profit' }));
    await waitFor(() => expect(mockPost).toHaveBeenCalledWith(ACT, expect.objectContaining({ params: expect.objectContaining({ path: { id: 5, rec: 7, action: 'tried' } }) })));
  });

  it('says when the family did it, with nothing left to press', async () => {
    answer(item(7, 'profit', [{ action: 'tried', at: '2026-12-31T16:30:00Z', scheduled_for: null }]));
    await draw();
    expect(await screen.findByText('You did this on Thu, 31 Dec')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /We did this/ })).toBeNull();
  });

  it('keeps the time a parent chooses', async () => {
    answer(item(7, 'profit'));
    await draw();
    await fireEvent.press(await screen.findByRole('button', { name: 'Choose a time: Mathematics: profit' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Save this time' }));
    await waitFor(() => expect(mockPost).toHaveBeenCalledTimes(1));
    expect(mockPost.mock.calls[0][1]).toMatchObject({ params: { path: { action: 'schedule' } }, body: { scheduled_for: expect.stringMatching(/T16:00:00/) } });
  });

  it('asks the teacher about the task the parent names', async () => {
    answer(item(7, 'profit'), item(8, 'fractions'));
    await draw();
    await fireEvent.press(await screen.findByText('Ask the teacher for help'));
    await fireEvent.press(screen.getByRole('button', { name: /^Which task/ }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Mathematics: fractions, An exercise' }));
    await fireEvent.changeText(screen.getByLabelText('What do you need help with?'), 'The book isn’t at home');
    await fireEvent.press(screen.getByRole('button', { name: 'Ask the teacher' }));
    await waitFor(() => expect(mockPost).toHaveBeenCalledWith(ACT, expect.objectContaining({ params: expect.objectContaining({ path: { id: 5, rec: 8, action: 'request_help' } }), body: { note: 'The book isn’t at home' } })));
  });

  it('shows three tasks, and the rest when asked', async () => {
    answer(item(1, 'a'), item(2, 'b'), item(3, 'c'), item(4, 'd'));
    await draw();
    await screen.findByText('Talk about c.');
    expect(screen.queryByText('Talk about d.')).toBeNull();
    await fireEvent.press(screen.getByText('Show 1 more'));
    expect(screen.getByText('Talk about d.')).toBeTruthy();
  });

  it('is not there when nothing is set, and says so when it can’t be read', async () => {
    answer();
    await draw();
    await waitFor(() => expect(mockGet).toHaveBeenCalled());
    expect(screen.queryByText(/How you can help/)).toBeNull();
    await screen.unmount();
    mockGet.mockResolvedValue({ error: { detail: 'Maple is busy.' } });
    await draw();
    expect(await screen.findByText('Maple is busy.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});
