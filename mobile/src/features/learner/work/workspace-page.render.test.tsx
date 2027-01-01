/** On a phone the learner's work sits above the checklist, so a button that opens part of it must also bring it into sight. */
import { fireEvent, render, screen } from '@testing-library/react-native';

import { toast } from '@/lib/toast';
import { assignmentWork } from '@/mock/assignment-work';

import type { WorkActions, WorkPage } from './workspace';
import { WorkspacePage } from './WorkspacePage';

const mockBring = jest.fn();
let mockWidth = 390;
// The real part goes nowhere on a phone unless the page hands it the page's scroll, so the test notes whether it did.
jest.mock('@/components/shell/bring-into-view', () => {
  const real = jest.requireActual('@/components/shell/bring-into-view');
  const { useContext } = jest.requireActual('react');
  return {
    ...real,
    useBringIntoView: () => {
      const host = useContext(real.ScrollHost);
      return [{ current: null }, () => mockBring(host ? 'on the page’s scroll' : 'with no scroll to move')];
    },
  };
});
jest.mock('@/lib/window-size', () => ({ useWindowDimensions: () => ({ width: mockWidth, height: 844, scale: 2, fontScale: 1 }) }));
jest.mock('expo-audio', () => ({}));
jest.mock('./SubmitReview', () => ({ SubmitReview: ({ onSent }: { onSent: () => void }) => jest.requireActual('react').createElement(jest.requireActual('react-native').Text, { onPress: onSent }, 'submit') }));
jest.mock('./EditorCard', () => ({ EditorCard: ({ s, tab, onTab }: { s: { voice: { hold: (on: boolean) => void } }; tab: string; onTab: (tab: string) => void }) => jest.requireActual('react').createElement(jest.requireActual('react-native').Text, { onPress: () => onTab('files'), onLongPress: () => s.voice.hold(true) }, `editor ${tab}`) }));
jest.mock('@/lib/toast', () => ({ toast: jest.fn() }));

const work = {
  ...assignmentWork,
  version: 'v1',
  status: 'due',
  thinking: null,
  returned: null,
  code: '',
  code_language: '',
  checklist: [],
  uploads: [],
  rubric: [],
  viva: { required: true, alone: false, max_seconds: 60, tips: [] },
  editable: true,
  closed: false,
} as unknown as WorkPage;
/** The same work with nothing left to do before it can go in. */
const ready = { ...work, viva: { ...work.viva, required: false } } as WorkPage;
const actions = { save: jest.fn(async () => 'v2'), submit: jest.fn(async () => undefined) } as unknown as WorkActions;

beforeEach(() => {
  mockBring.mockClear();
  mockWidth = 390;
});

it('opens work set as a viva at its recorder', async () => {
  await render(<WorkspacePage work={{ ...work, viva: { ...work.viva, alone: true } } as WorkPage} actions={actions} />);
  expect(screen.getByText('editor viva')).toBeTruthy();
});

it('stays at the recorder while it records, whichever tab is pressed, so what was said is kept', async () => {
  await render(<WorkspacePage work={{ ...work, viva: { ...work.viva, alone: true } } as WorkPage} actions={actions} />);
  await fireEvent(screen.getByText('editor viva'), 'longPress');
  await fireEvent.press(screen.getByText('editor viva'));
  await fireEvent.press(screen.getByRole('tab', { name: 'Submit' }));
  expect(screen.getByText('editor viva')).toBeTruthy();
  expect(toast).toHaveBeenCalledTimes(2);
  expect(toast).toHaveBeenLastCalledWith('Press Stop first, so your recording is kept.');
});

it('brings the recorder into sight when Record viva is pressed below it on a phone', async () => {
  await render(<WorkspacePage work={work} actions={actions} />);
  expect(mockBring).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', { name: 'Record viva' }));
  expect(screen.getByText('editor viva')).toBeTruthy();
  expect(mockBring.mock.calls).toEqual([['on the page’s scroll']]);
});

it('brings it into sight again when the same button is pressed twice', async () => {
  await render(<WorkspacePage work={work} actions={actions} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Record viva' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Record viva' }));
  expect(mockBring).toHaveBeenCalledTimes(2);
});

it('leaves the page where it is on a wide screen, where the work is beside the checklist', async () => {
  mockWidth = 1440;
  await render(<WorkspacePage work={work} actions={actions} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Record viva' }));
  expect(screen.getByText('editor viva')).toBeTruthy();
  expect(mockBring).not.toHaveBeenCalled();
});

const HERE = [['on the page’s scroll']];

it('opens the Submit tab at its start from the button under the work', async () => {
  await render(<WorkspacePage work={ready} actions={actions} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Submit assignment' }));
  expect(screen.getByText('submit')).toBeTruthy();
  expect(mockBring.mock.calls).toEqual(HERE);
});

it('opens the work at its start from the button under the instructions, and again the next time', async () => {
  await render(<WorkspacePage work={ready} actions={actions} />);
  await fireEvent.press(screen.getByRole('tab', { name: 'Instructions' }));
  expect(mockBring).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', { name: 'Start my work' }));
  expect(mockBring.mock.calls).toEqual(HERE);
  await fireEvent.press(screen.getByRole('button', { name: 'Submit assignment' }));
  expect(mockBring).toHaveBeenCalledTimes(2);
});

it('moves nothing when a tab at the top is pressed, even after a button has', async () => {
  await render(<WorkspacePage work={work} actions={actions} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Record viva' }));
  mockBring.mockClear();
  await fireEvent.press(screen.getByRole('tab', { name: 'Instructions' }));
  await fireEvent.press(screen.getByRole('tab', { name: 'My Work' }));
  expect(mockBring).not.toHaveBeenCalled();
});

it('goes up to the receipt once the work has gone', async () => {
  await render(<WorkspacePage work={ready} actions={actions} />);
  await fireEvent.press(screen.getByRole('tab', { name: 'Submit' }));
  expect(mockBring).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText('submit'));
  expect(mockBring.mock.calls).toEqual(HERE);
});
