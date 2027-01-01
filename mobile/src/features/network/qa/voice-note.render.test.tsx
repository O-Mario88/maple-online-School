/** A recording pauses when its page is left, and one the microphone allows too late never starts. */
import { act, render } from '@testing-library/react-native';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { InFrontScreen } from '@/lib/media/in-front';

import { useVoiceNote } from './use-voice-note';

const mockOrder: string[] = [];
const mockNow = { isRecording: false, durationMillis: 0, focused: true };
let mockAllowed: Promise<{ granted: boolean }> = Promise.resolve({ granted: true });
const mockRecorder = { uri: 'a.m4a', prepareToRecordAsync: async () => undefined, record: () => mockOrder.push('record'), pause: () => mockOrder.push('pause'), stop: async () => undefined };
jest.mock('expo-router', () => ({ useIsFocused: () => mockNow.focused, router: {} }));
jest.mock('expo-audio', () => ({
  RecordingPresets: {},
  requestRecordingPermissionsAsync: () => mockAllowed,
  setAudioModeAsync: async () => undefined,
  useAudioRecorder: () => mockRecorder,
  useAudioRecorderState: () => ({ ...mockNow }),
}));

type Note = ReturnType<typeof useVoiceNote>;
const mockNote: { now?: Note } = {};
function Recorder() {
  const voice = useVoiceNote();
  useEffect(() => void Object.assign(mockNote, { now: voice }));
  return null;
}
const page = () => (
  <InFrontScreen>
    <Recorder />
  </InFrontScreen>
);

let background: (state: 'background') => void = () => undefined;
beforeEach(() => {
  mockOrder.length = 0;
  Object.assign(mockNow, { isRecording: false, durationMillis: 0, focused: true });
  mockAllowed = Promise.resolve({ granted: true });
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_, listener) => {
    background = listener as typeof background;
    return { remove: () => undefined } as ReturnType<typeof AppState.addEventListener>;
  });
});

async function recording() {
  const view = await render(page());
  await act(async () => void (await mockNote.now?.start()));
  mockNow.isRecording = true;
  await view.rerender(page());
  expect(mockOrder).toEqual(['record']);
  return view;
}

test('opening another page over it pauses it, and it can carry on afterwards', async () => {
  const view = await recording();
  mockNow.focused = false;
  await view.rerender(page());
  expect(mockOrder).toEqual(['record', 'pause']);
  Object.assign(mockNow, { isRecording: false, focused: true });
  await view.rerender(page());
  expect(mockNote.now).toMatchObject({ recording: true, paused: true });
  await act(async () => mockNote.now?.resume());
  expect(mockOrder).toEqual(['record', 'pause', 'record']);
});

test('what was said is kept with the kind of sound it is', async () => {
  await recording();
  await act(async () => expect(await mockNote.now?.stop()).toEqual({ uri: 'a.m4a', durationMs: 0, type: 'audio/mp4', ending: 'm4a' }));
});

test('putting the app away pauses it', async () => {
  await recording();
  await act(async () => background('background'));
  expect(mockOrder).toEqual(['record', 'pause']);
  expect(mockNote.now).toMatchObject({ paused: true });
});

test('one the microphone allows after the page is left never starts', async () => {
  let allow: (answer: { granted: boolean }) => void = () => undefined;
  mockAllowed = new Promise((done) => (allow = done));
  const view = await render(page());
  const starting = mockNote.now?.start();
  mockNow.focused = false;
  await view.rerender(page());
  await act(async () => {
    allow({ granted: true });
    expect(await starting).toBe(false);
  });
  expect(mockOrder).toEqual([]);
});
