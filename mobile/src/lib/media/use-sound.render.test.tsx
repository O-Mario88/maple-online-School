/** A voice note stops when its page is left, and one that starts late is silenced. */
import { act, render } from '@testing-library/react-native';
import { useEffect } from 'react';

import { InFrontScreen } from './in-front';
import { CANNOT_PLAY, useSound } from './use-sound';

const mockOrder: string[] = [];
const mockNow = { playing: false, currentTime: 0, duration: 20, didJustFinish: false, focused: true, error: null as string | null };
const mockPlayer = { replace: (url: string) => mockOrder.push(`load ${url}`), play: () => mockOrder.push('play'), pause: () => mockOrder.push('pause'), seekTo: (at: number) => mockOrder.push(`seek ${at}`) };
jest.mock('expo-router', () => ({ useIsFocused: () => mockNow.focused, router: {} }));
const mockSaid: string[] = [];
jest.mock('@/lib/toast', () => ({ toast: (words: string) => mockSaid.push(words) }));
jest.mock('expo-audio', () => ({ useAudioPlayer: () => mockPlayer, useAudioPlayerStatus: () => ({ ...mockNow }) }));

const mockNote = { toggle: () => undefined as void };
const toggle = () => mockNote.toggle();
function Note({ seconds }: { seconds?: number }) {
  const sound = useSound('/a.m4a', seconds);
  useEffect(() => void Object.assign(mockNote, { toggle: sound.toggle }));
  return null;
}
const page = (seconds?: number) => (
  <InFrontScreen>
    <Note seconds={seconds} />
  </InFrontScreen>
);

beforeEach(() => {
  mockOrder.length = 0;
  mockSaid.length = 0;
  Object.assign(mockNow, { playing: false, currentTime: 0, duration: 20, didJustFinish: false, focused: true, error: null });
});

test('it plays, pauses, and stops when another page opens over it', async () => {
  const view = await render(page());
  await act(async () => toggle());
  mockNow.playing = true;
  await view.rerender(page());
  await act(async () => toggle());
  expect(mockOrder).toEqual(['play', 'pause']);
  mockNow.playing = false;
  await view.rerender(page());
  await act(async () => toggle());
  Object.assign(mockNow, { playing: true, focused: false });
  await view.rerender(page());
  expect(mockOrder.slice(2, 4)).toEqual(['play', 'pause']);
});

test('one that starts by itself is paused', async () => {
  mockNow.playing = true;
  await render(page());
  expect(mockOrder).toEqual(['pause']);
});

test('one heard to its end starts again', async () => {
  Object.assign(mockNow, { currentTime: 12, duration: 0 });
  await render(page(12));
  await act(async () => toggle());
  expect(mockOrder).toEqual(['seek 0', 'play']);
});

test('one this device cannot play says so, and is fetched again for the next try', async () => {
  mockNow.error = 'Cannot Open';
  const view = await render(page());
  await act(async () => toggle());
  expect(mockSaid).toEqual([CANNOT_PLAY]);
  expect(mockOrder).toEqual(['load /a.m4a']);
  mockNow.error = null;
  await view.rerender(page());
  await act(async () => toggle());
  expect(mockOrder).toEqual(['load /a.m4a', 'play']);
});
