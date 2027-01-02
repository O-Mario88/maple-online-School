/** What plays stops the moment its page is left, by every way out, and never starts itself again. */
import { act, render } from '@testing-library/react-native';
import { useEffect } from 'react';
import { AppState, BackHandler } from 'react-native';

import { InFrontScreen } from './in-front';
import { type PlaySession, stopPlayback, usePlaySession } from './playback';

const mockOrder: string[] = [];
const mockScreen = { focused: true };
jest.mock('expo-router', () => {
  const ways = ['push', 'navigate', 'replace', 'back', 'dismissTo'];
  return { useIsFocused: () => mockScreen.focused, router: Object.fromEntries(ways.map((w) => [w, () => mockOrder.push(w)])) };
});
const { router } = jest.requireMock('expo-router') as { router: Record<string, (to?: string) => void> };

const sessions: Record<string, PlaySession> = {};
const session = { begin: (play: () => void) => sessions.video.begin(play), allowed: () => sessions.video.allowed() };
function Player({ name = 'video' }: { name?: string }) {
  const mine = usePlaySession(() => void mockOrder.push(`pause ${name}`));
  useEffect(() => void Object.assign(sessions, { [name]: mine }), [name, mine]);
  return null;
}
const play = () => void mockOrder.push('play');

const appGoes = { to: (_: string) => undefined as void };
const press = { back: () => false as boolean | null | undefined };
beforeEach(() => {
  stopPlayback();
  mockOrder.length = 0;
  mockScreen.focused = true;
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_, heard) => {
    appGoes.to = heard as (s: string) => void;
    return { remove: jest.fn() } as never;
  });
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_, heard) => {
    press.back = heard as never;
    return { remove: jest.fn() } as never;
  });
});

test.each(['push', 'navigate', 'replace', 'back', 'dismissTo'])('router.%s pauses it before the page changes', async (way) => {
  await render(<Player />);
  session.begin(play);
  router[way]('/learn/course');
  expect(mockOrder).toEqual(['play', 'pause video', way]);
  expect(session.allowed()).toBe(false);
});

test('leaving twice pauses it once, and the router is its own again afterwards', async () => {
  const own = router.push;
  await render(<Player />);
  session.begin(play);
  expect(router.push).not.toBe(own);
  stopPlayback();
  stopPlayback();
  expect(router.push).toBe(own);
  expect(mockOrder).toEqual(['play', 'pause video']);
});

test('a screen still open under another one is paused, and cannot start', async () => {
  const page = () => (
    <InFrontScreen>
      <Player />
    </InFrontScreen>
  );
  const view = await render(page());
  session.begin(play);
  mockScreen.focused = false;
  await view.rerender(page());
  expect(mockOrder).toEqual(['play', 'pause video']);
  session.begin(play);
  expect(mockOrder).toHaveLength(2);
  mockScreen.focused = true;
  await view.rerender(page());
  expect(mockOrder).toHaveLength(2);
  session.begin(play);
  expect(mockOrder).toEqual(['play', 'pause video', 'play']);
});

test('the phone’s Back button and putting the app away pause it, and Back still goes back', async () => {
  await render(<Player />);
  session.begin(play);
  expect(press.back()).toBe(false);
  session.begin(play);
  await act(async () => appGoes.to('background'));
  expect(mockOrder).toEqual(['play', 'pause video', 'play', 'pause video']);
});

test('closing the page pauses it', async () => {
  const view = await render(<Player />);
  session.begin(play);
  await view.unmount();
  expect(mockOrder).toEqual(['play', 'pause video']);
});

test('one thing plays at a time', async () => {
  await render(
    <>
      <Player />
      <Player name="voice note" />
    </>,
  );
  session.begin(play);
  sessions['voice note'].begin(play);
  expect(mockOrder).toEqual(['play', 'pause video', 'play']);
  expect([session.allowed(), sessions['voice note'].allowed()]).toEqual([false, true]);
});
