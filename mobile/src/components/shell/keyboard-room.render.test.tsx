/// <reference types="node" />
/**
 * On Android the keyboard slides over the page. On 1 January 2027 a learner's badge code, and every other box low on a
 * page, was typed behind it. The app's root gives up the room the keyboard covers, once for every page.
 */
import { act, render, screen } from '@testing-library/react-native';
import fs from 'fs';
import path from 'path';
import { Keyboard, StyleSheet, Text, View } from 'react-native';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';

import { KeyboardRoom } from './KeyboardRoom.android';

type Heard = (e: { endCoordinates: { screenY: number } }) => void;
const heard: Record<string, Heard> = {};

beforeEach(() => {
  jest.spyOn(Keyboard, 'addListener').mockImplementation(((name: string, tell: Heard) => {
    heard[name] = tell;
    return { remove: jest.fn() };
  }) as never);
  // The whole screen: 800 high, from the very top of the glass.
  jest.spyOn(View.prototype as unknown as { measure: (tell: (...at: number[]) => void) => void }, 'measure').mockImplementation((tell) => tell(0, 0, 400, 800, 0, 0));
});

const roomAtTheFoot = () => StyleSheet.flatten(screen.getByTestId('keyboard-room').props.style).paddingBottom;

function Bar() {
  return <Text testID="bar">{JSON.stringify(useSafeAreaInsets())}</Text>;
}

/** A phone with this much at its foot to keep clear of, and a page on it. */
const phone = (bottom: number) => (
  <SafeAreaInsetsContext.Provider value={{ top: 52, right: 0, bottom, left: 0 }}>
    <KeyboardRoom>
      <Bar />
    </KeyboardRoom>
  </SafeAreaInsetsContext.Provider>
);

describe('the keyboard on Android', () => {
  it('takes its room from the page, and gives it back', async () => {
    await render(phone(24));
    expect(roomAtTheFoot()).toBe(0);
    await act(async () => heard.keyboardDidShow({ endCoordinates: { screenY: 500 } }));
    expect(roomAtTheFoot()).toBe(300);
    await act(async () => heard.keyboardDidHide({ endCoordinates: { screenY: 800 } }));
    expect(roomAtTheFoot()).toBe(0);
  });

  // Android counts the keyboard as the phone's bottom edge while it is up: the tab bar stood that much higher again.
  it('takes that room once: nothing in the page keeps clear of the same keyboard', async () => {
    const told = () => JSON.parse(screen.getByTestId('bar').props.children as string) as { top: number; bottom: number };
    await render(phone(24));
    expect(told()).toMatchObject({ top: 52, bottom: 24 });
    await act(async () => heard.keyboardDidShow({ endCoordinates: { screenY: 500 } }));
    await screen.rerender(phone(300));
    expect(told()).toMatchObject({ top: 52, bottom: 0 });
    await act(async () => heard.keyboardDidHide({ endCoordinates: { screenY: 800 } }));
    await screen.rerender(phone(24));
    expect(told()).toMatchObject({ top: 52, bottom: 24 });
  });

  it('holds every page of the app', () => {
    const root = fs.readFileSync(path.join(__dirname, '../../app/_layout.tsx'), 'utf8');
    expect(root).toMatch(/<KeyboardRoom>\s*<RootNavigator \/>/);
  });
});
