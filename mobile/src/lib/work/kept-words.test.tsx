/** Typed boxes with a Save button: their words are on the device until Maple has them. */
import { act, renderHook } from '@testing-library/react-native';

import { useKeptBoxes, useKeptText } from './kept-words';

const mockKept = new Map<string, unknown>();
jest.mock('./unsent', () => ({
  readUnsent: (me: number, work: string) => mockKept.get(`${me}.${work}`) ?? null,
  keepUnsent: (me: number, work: string, value: unknown) => {
    mockKept.set(`${me}.${work}`, value);
    return true;
  },
  dropUnsent: (me: number, work: string) => mockKept.delete(`${me}.${work}`),
}));
const mockMe: { id?: number } = {};
jest.mock('@/lib/auth/auth-context', () => ({ useOptionalMe: () => (mockMe.id === undefined ? undefined : { id: mockMe.id }) }));

const pass = () => act(async () => void jest.advanceTimersByTime(400));

beforeEach(() => {
  jest.useFakeTimers();
  mockKept.clear();
  mockMe.id = 7;
});
afterEach(() => jest.useRealTimers());

it('keeps what is typed, puts it back next time, and lets it go once Maple has it', async () => {
  const first = await renderHook(() => useKeptText('report', ''));
  await act(async () => first.result.current[1]('We counted 40 stalls.'));
  await first.unmount();
  expect(mockKept.get('7.report')).toEqual({ was: { text: '' }, now: { text: 'We counted 40 stalls.' } });

  const again = await renderHook(({ saved }: { saved: string }) => useKeptText('report', saved), { initialProps: { saved: '' } });
  expect(again.result.current[0]).toBe('We counted 40 stalls.');
  await again.rerender({ saved: 'We counted 40 stalls.' });
  await pass();
  expect(mockKept.size).toBe(0);
});

it('joins words that were saved from another device in the meantime', async () => {
  mockKept.set('7.practical', { was: { plan: '', result: '' }, now: { plan: 'Weigh it first', result: '' } });
  const { result } = await renderHook(() => useKeptBoxes('practical', { plan: 'Heat it first', result: '12 g' }));
  expect(result.current[0]).toEqual({ plan: 'Heat it first\n\nWeigh it first', result: '12 g' });
});

it('finds the words when who is reading becomes known only later', async () => {
  mockMe.id = undefined;
  mockKept.set('7.report', { was: { text: '' }, now: { text: 'Kept' } });
  const { result, rerender } = await renderHook(() => useKeptText('report', ''));
  expect(result.current[0]).toBe('');
  mockMe.id = 7;
  await rerender({});
  expect(result.current[0]).toBe('Kept');
});

it('keeps nothing for work that can only be read, and passes over what it cannot understand', async () => {
  mockKept.set('7.report', { now: 'old' });
  const { result } = await renderHook(() => useKeptText('report', 'Saved'));
  expect(result.current[0]).toBe('Saved');
  mockKept.clear();
  const closed = await renderHook(() => useKeptText(null, 'Saved'));
  await act(async () => closed.result.current[1]('Changed'));
  await pass();
  expect(mockKept.size).toBe(0);
});

it('joins words that reach Maple from elsewhere while the page is open, and knows its own save', async () => {
  const { result, rerender } = await renderHook(({ saved, sending }: { saved: string; sending: boolean }) => useKeptText('report', saved, sending), { initialProps: { saved: '', sending: false } });
  await act(async () => result.current[1]('Cost is 20'));
  await rerender({ saved: '', sending: true });
  await act(async () => result.current[1]('Cost is 25'));
  await rerender({ saved: 'Cost is 20', sending: true });
  await rerender({ saved: 'Cost is 20', sending: false });
  expect(result.current[0]).toBe('Cost is 25');

  await rerender({ saved: 'Sales are 30', sending: false });
  expect(result.current[0]).toBe('Sales are 30\n\nCost is 25');
});

// Checking an exercise closes its questions as the marks arrive, and only then clears them: the next try opened with the last one's answers.
it('lets the words go when they are cleared after the page has closed', async () => {
  const { result, unmount } = await renderHook(() => useKeptText('exercise.2', ''));
  const write = result.current[1];
  await act(async () => write('{"6":{"choice":2}}'));
  await unmount();
  expect(mockKept.size).toBe(1);
  await act(async () => write(''));
  expect(mockKept.size).toBe(0);
});
