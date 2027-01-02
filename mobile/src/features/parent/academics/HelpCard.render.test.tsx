import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { ShellContext } from '@/components/ui';

import { HelpCard } from './HelpCard';

const mockGet = jest.fn();
const mockPost = jest.fn();
jest.mock('@/lib/api/client', () => ({ api: { GET: (...a: unknown[]) => mockGet(...a), POST: (...a: unknown[]) => mockPost(...a) } }));
jest.mock('@/lib/toast', () => ({ toast: jest.fn() }));

const ACT = '/api/v1/parent/children/{id}/study-support/{rec}/{action}/';
const item = (id: number, topic: string, actions: unknown[] = []) => ({
  id, subject: 'Mathematics', skill: topic, topic, outcome: '', objective: '', done_when: '', resource_kind: 'exercise', resource_title: 'An exercise', effort_minutes: 10, due_on: '2030-01-01', review_on: '2030-01-05', before_percent: 42, required: true,
  home_action: '', parent_prompt: `Talk about ${topic}.`, set_together: String(id), fallback: '', state: 'assigned', teacher: 'Tessa Nakimuli', actions, choices: [],
});
const answer = (...results: unknown[]) => mockGet.mockResolvedValue({ data: { child: 'Liam Okello', results, improved: [] } });
const sent = (rec: number, action: string) => expect.objectContaining({ params: expect.objectContaining({ path: { id: 5, rec, action } }) });
const draw = (wide = true) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { gcTime: 0 } } })}>
      <ShellContext.Provider value={{ inShell: true, wide }}>
        <HelpCard child={{ learnerId: 5, name: 'Liam Okello' }} />
      </ShellContext.Provider>
    </QueryClientProvider>,
  );

beforeEach(() => {
  mockGet.mockReset();
  mockPost.mockReset().mockResolvedValue({ data: { saved: true } });
});

describe('how you can help', () => {
  it.each([true, false])('tells the teacher the parent has seen it, and says it doesn’t mark the work (wide: %s)', async (wide) => {
    answer(item(7, 'profit'));
    await draw(wide);
    expect(await screen.findByText('Helping Liam with Mathematics')).toBeTruthy();
    expect(screen.getByText('Talk about profit.')).toBeTruthy();
    expect(screen.getByText('This tells the teacher you know. It doesn’t mark Liam’s work as done.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'I have seen this: Mathematics, profit' }));
    await waitFor(() => expect(mockPost).toHaveBeenCalledWith(ACT, sent(7, 'seen')));
  });

  it('once seen, asks whether they helped', async () => {
    answer(item(7, 'profit', [{ action: 'seen', mine: true, at: '2026-12-31T16:30:00Z', scheduled_for: null }]));
    await draw();
    expect(await screen.findByText('You saw this on Thu, 31 Dec')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /I have seen this/ })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'We did this: Mathematics, profit' }));
    await waitFor(() => expect(mockPost).toHaveBeenCalledWith(ACT, sent(7, 'tried')));
  });

  it('once helped, leaves only the teacher to ask', async () => {
    answer(item(7, 'profit', [{ action: 'tried', mine: true, at: '2026-12-31T16:30:00Z', scheduled_for: null }]));
    await draw();
    expect(await screen.findByText('You helped with this on Thu, 31 Dec')).toBeTruthy();
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  it('keeps the time a parent chooses', async () => {
    answer(item(7, 'profit'));
    await draw();
    await fireEvent.press(await screen.findByRole('button', { name: 'Set a reminder: Mathematics, profit' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Save this time' }));
    await waitFor(() => expect(mockPost).toHaveBeenCalledTimes(1));
    expect(mockPost.mock.calls[0][1]).toMatchObject({ params: { path: { action: 'schedule' } }, body: { scheduled_for: expect.stringMatching(/T16:00:00/) } });
  });

  it('asks the teacher about the card it is on', async () => {
    answer(item(7, 'profit'), item(8, 'fractions'));
    await draw();
    await fireEvent.press(await screen.findByRole('button', { name: 'Ask the teacher: Mathematics, fractions' }));
    await fireEvent.changeText(screen.getByLabelText('What do you need help with?'), 'The book isn’t at home');
    await fireEvent.press(screen.getByRole('button', { name: 'Ask the teacher' }));
    await waitFor(() => expect(mockPost).toHaveBeenCalledWith(ACT, expect.objectContaining({ params: expect.objectContaining({ path: { id: 5, rec: 8, action: 'request_help' } }), body: { note: 'The book isn’t at home' } })));
  });

  it('shows three, and the rest when asked', async () => {
    answer(item(1, 'a'), item(2, 'b'), item(3, 'c'), item(4, 'd'));
    await draw();
    await screen.findByText('Talk about c.');
    expect(screen.queryByText('Talk about d.')).toBeNull();
    await fireEvent.press(screen.getByText('Show 1 more'));
    expect(screen.getByText('Talk about d.')).toBeTruthy();
  });

  it('shows what improved, with nothing left to help with', async () => {
    mockGet.mockResolvedValue({ data: { child: 'Liam Okello', results: [], improved: [{ subject: 'Mathematics', skill: 'Ratios', before: 41, after: 72, checked_on: '2026-12-29', next_on: '', kept: true }] } });
    await draw();
    expect(await screen.findByText('Ratios: 41% to 72%')).toBeTruthy();
    expect(screen.getByText('Improved')).toBeTruthy();
    expect(screen.queryByText(/^Helping/)).toBeNull();
  });

  it('is not there when nothing is set, and says so when it can’t be read', async () => {
    answer();
    await draw();
    await waitFor(() => expect(mockGet).toHaveBeenCalled());
    expect(screen.queryByText(/Helping|How you can help/)).toBeNull();
    await screen.unmount();
    mockGet.mockResolvedValue({ error: { detail: 'Maple is busy.' } });
    await draw();
    expect(await screen.findByText('Maple is busy.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});
