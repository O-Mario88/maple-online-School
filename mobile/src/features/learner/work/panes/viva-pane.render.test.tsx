/**
 * A recording is the learner's work from the moment they press Stop: one that could not be sent waits to be sent again
 * instead of having to be said again, and one that arrived is cleared from the phone.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';

import { forgetFile } from '@/lib/files/forget-file';

import type { Workspace } from '../useWorkspace';
import { VivaPane } from './VivaPane';

type Voice = Workspace['voice'];

const mockVoice = { recording: true, start: jest.fn() };
/** A recorder that is on, and keeps whether it is in state, as the real one does. */
jest.mock('@/features/network/qa/use-voice-note', () => ({
  useVoiceNote: () => {
    const [recording, setRecording] = jest.requireActual('react').useState(mockVoice.recording);
    const turn = (on: boolean) => {
      mockVoice.recording = on;
      setRecording(on);
    };
    const start = async () => {
      mockVoice.start();
      turn(true);
      return true;
    };
    const stop = async () => {
      turn(false);
      return { uri: 'file:///cache/said.m4a', durationMs: 4000, type: 'audio/mp4', ending: 'm4a' };
    };
    return { recording, paused: false, elapsedMs: 4000, start, stop, pause: () => undefined, resume: () => undefined };
  },
}));
jest.mock('@/lib/media/use-sound', () => ({ useSound: () => ({ status: {}, toggle: () => undefined }) }));
jest.mock('./uploads', () => ({ useUploadAddress: () => ({ data: 'file:///sent.m4a' }) }));
jest.mock('@/lib/files/forget-file', () => ({ forgetFile: jest.fn() }));

const hold = jest.fn();
/** The page, which holds what was said while the learner looks at another tab. */
function Page({ add, shown = true }: { add: jest.Mock; shown?: boolean }) {
  const [unsent, keep] = useState<Voice['unsent']>(null);
  const s = { work: { viva: { required: true, alone: true, max_seconds: 60, tips: [] }, uploads: [], editable: true }, add, remove: jest.fn(), voice: { unsent, keep, speaking: false, hold } } as unknown as Workspace;
  return shown ? <VivaPane s={s} /> : null;
}
const SAID = ['voice', [{ uri: 'file:///cache/said.m4a', name: 'Viva.m4a', type: 'audio/mp4' }], 4];

beforeEach(() => {
  jest.clearAllMocks();
  mockVoice.recording = true;
});

const stop = () => fireEvent.press(screen.getByRole('button', { name: 'Stop' }));

it('one that could not be sent is kept, and sent again when asked', async () => {
  const add = jest.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  await render(<Page add={add} />);
  await stop();
  expect(screen.getByText('It is not sent yet. Check your connection, then try again before you leave this page.')).toBeTruthy();
  expect(forgetFile).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', { name: 'Not sent. Try again' }));
  expect(add.mock.calls).toEqual([SAID, SAID]);
  expect(screen.queryByRole('button', { name: 'Not sent. Try again' })).toBeNull();
  expect(forgetFile).toHaveBeenCalledWith('file:///cache/said.m4a');
});

it('one that arrived is cleared from the phone', async () => {
  const add = jest.fn().mockResolvedValue(true);
  await render(<Page add={add} />);
  await stop();
  expect(add.mock.calls).toEqual([SAID]);
  expect(forgetFile).toHaveBeenCalledWith('file:///cache/said.m4a');
});

it('recording again lets go of the one that was not sent', async () => {
  await render(<Page add={jest.fn().mockResolvedValue(false)} />);
  await stop();
  await fireEvent.press(screen.getByRole('button', { name: 'Record again' }));
  expect(mockVoice.start).toHaveBeenCalled();
  expect(forgetFile).toHaveBeenCalledWith('file:///cache/said.m4a');
  expect(screen.queryByRole('button', { name: 'Not sent. Try again' })).toBeNull();
});

it('one that was not sent is still there after looking at another tab', async () => {
  const add = jest.fn().mockResolvedValue(false);
  const { rerender } = await render(<Page add={add} />);
  await stop();
  await rerender(<Page add={add} shown={false} />);
  await rerender(<Page add={add} />);
  expect(screen.getByRole('button', { name: 'Not sent. Try again' })).toBeTruthy();
});

it('one that was not sent can be let go', async () => {
  await render(<Page add={jest.fn().mockResolvedValue(false)} />);
  await stop();
  await fireEvent.press(screen.getByRole('button', { name: 'Remove recording' }));
  expect(forgetFile).toHaveBeenCalledWith('file:///cache/said.m4a');
  expect(screen.getByText('Explain your work aloud')).toBeTruthy();
});

it('tells the page while it records, and when it stops', async () => {
  await render(<Page add={jest.fn().mockResolvedValue(true)} />);
  expect(hold).toHaveBeenLastCalledWith(true);
  await stop();
  expect(hold).toHaveBeenLastCalledWith(false);
});
