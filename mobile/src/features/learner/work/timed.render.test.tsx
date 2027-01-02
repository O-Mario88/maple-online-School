/** Work with a time limit: shut until the learner starts it, counted down by Maple's clock, and handed in on the bell. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { assignmentWork } from '@/mock/assignment-work';

import type { WorkActions, WorkPage } from './workspace';
import { WorkspacePage } from './WorkspacePage';

const mockToast = jest.fn();
jest.mock('@/lib/toast', () => ({ toast: (...a: unknown[]) => mockToast(...a) }));
jest.mock('expo-router/head', () => () => null);
jest.mock('expo-audio', () => ({}));
jest.mock('./EditorCard', () => {
  const { createElement } = jest.requireActual('react');
  return { EditorCard: ({ s }: { s: { type: (c: object) => void } }) => createElement(jest.requireActual('react-native').Text, { onPress: () => s.type({ solution: 'x = 4' }) }, 'the editor') };
});

const MINUTE = 60_000;
const at = (seconds_left: number | null) => ({ minutes: 45, started_at: seconds_left === null ? null : '2027-01-02T09:00:00Z', ends_at: seconds_left === null ? null : '2027-01-02T09:45:00Z', seconds_left });
const page = (over: Partial<WorkPage> = {}): WorkPage =>
  ({
    ...assignmentWork, version: 'v1', status: 'due', thinking: null, returned: null, solution: '', final_answer: '', code: '', code_language: '', checklist: [], uploads: [], files: [], rubric: [], steps: [], resources: [],
    viva: { required: true, alone: false, max_seconds: 60, tips: [] }, editable: true, closed: false, late_seconds: 0, timed: at(null), ...over,
  }) as unknown as WorkPage;
const actionsWith = (over: Partial<WorkActions> = {}) =>
  ({ save: jest.fn(async () => 'v2'), submit: jest.fn(async () => undefined), start: jest.fn(async () => undefined), readAgain: jest.fn(async () => page()), ...over }) as unknown as WorkActions;
const pass = (ms: number) => act(async () => void (await jest.advanceTimersByTimeAsync(ms)));

beforeEach(() => {
  jest.useFakeTimers();
  mockToast.mockReset();
});
afterEach(() => jest.useRealTimers());

it('says how long the work takes before it opens, and starts it once', async () => {
  const actions = actionsWith();
  await render(<WorkspacePage work={page({ editable: false })} actions={actions} />);
  expect(screen.getByText('You have 45 minutes')).toBeTruthy();
  expect(screen.queryByText('the editor')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Start' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Start' }));
  expect(actions.start).toHaveBeenCalledTimes(1);
});

it('says why when it can’t be started, and offers no start once it has closed', async () => {
  const actions = actionsWith({ start: jest.fn(async () => Promise.reject(new Error('Your teacher withdrew this work.'))) });
  const { rerender } = await render(<WorkspacePage work={page({ editable: false })} actions={actions} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Start' }));
  expect(mockToast).toHaveBeenCalledWith('Your teacher withdrew this work.');
  await rerender(<WorkspacePage work={page({ editable: false, closed: true })} actions={actions} />);
  expect(screen.queryByRole('button', { name: 'Start' })).toBeNull();
});

it('counts down, warns once near the end, and hands in what is on the page on the bell', async () => {
  const actions = actionsWith();
  await render(<WorkspacePage work={page({ timed: at(6 * 60) })} actions={actions} />);
  await pass(1000);
  expect(screen.getByText('5:59 left')).toBeTruthy();
  await pass(MINUTE);
  expect(mockToast.mock.calls).toEqual([['5 minutes left.']]);
  await fireEvent.press(screen.getByText('the editor'));
  await pass(5 * MINUTE);
  expect(actions.submit).toHaveBeenCalledTimes(1);
  expect(actions.submit).toHaveBeenCalledWith(expect.objectContaining({ solution: 'x = 4' }), 'v2');
  expect(mockToast).toHaveBeenLastCalledWith('Time is up. Your work has been handed in.');
  await pass(MINUTE);
  expect(actions.submit).toHaveBeenCalledTimes(1);
});

it('says so when nothing was written, and asks Maple again once it has settled', async () => {
  const actions = actionsWith({ submit: jest.fn(async () => Promise.reject(new Error('There is no work to hand in yet.'))) });
  await render(<WorkspacePage work={page({ timed: at(2) })} actions={actions} />);
  await pass(3000);
  expect(screen.getByText('Time is up')).toBeTruthy();
  expect(screen.getByText(/^Nothing was written before the time ran out/)).toBeTruthy();
  expect(screen.queryByText('the editor')).toBeNull();
  const asked = (actions.readAgain as jest.Mock).mock.calls.length;
  await pass(41_000);
  expect(actions.readAgain).toHaveBeenCalledTimes(asked + 1);
});

it('runs no clock on work handed in, or back for changes', async () => {
  const { rerender } = await render(<WorkspacePage work={page({ status: 'submitted', editable: false, timed: at(0) })} actions={actionsWith()} />);
  expect(screen.queryByText(/ left$/)).toBeNull();
  expect(screen.queryByText('Time is up')).toBeNull();
  await rerender(<WorkspacePage work={page({ status: 'draft', timed: at(0), returned: { note: 'Show why.', hand_in_by: '2027-01-05T09:00:00Z', returned_at: '2027-01-02T09:00:00Z' } })} actions={actionsWith()} />);
  expect(screen.getByText('the editor')).toBeTruthy();
  expect(screen.queryByText('Time is up')).toBeNull();
});
