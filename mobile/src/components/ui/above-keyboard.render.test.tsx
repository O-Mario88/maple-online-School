/** A message box at the foot of a page stays above the iPhone's keyboard, wherever on the screen its page ends. */
import { act, render, screen } from '@testing-library/react-native';
import { Keyboard, Platform, StyleSheet, Text, View } from 'react-native';

import { AboveKeyboard } from './AboveKeyboard';

type Listener = (e: { endCoordinates: { screenY: number } }) => void;
const heard = new Map<string, Listener>();
const was = Platform.OS;

beforeEach(() => {
  Platform.OS = 'ios';
  heard.clear();
  jest.spyOn(Keyboard, 'addListener').mockImplementation(((name: string, fn: Listener) => {
    heard.set(name, fn);
    return { remove: () => heard.delete(name) };
  }) as never);
  // The page starts under a top bar 100 tall and ends 80 above the foot of the screen, where the tab bar is.
  jest.spyOn(View.prototype as unknown as { measureInWindow: (fn: (...n: number[]) => void) => void }, 'measureInWindow').mockImplementation((fn) => fn(0, 100, 390, 664));
});
afterEach(() => {
  Platform.OS = was;
  jest.restoreAllMocks();
});

const room = () => StyleSheet.flatten(screen.getByTestId('page').props.style).paddingBottom;

test('keeps as much room as the keyboard covers, and gives it back', async () => {
  await render(
    <AboveKeyboard testID="page" style={{ flex: 1 }}>
      <Text>Write a reply</Text>
    </AboveKeyboard>,
  );
  expect(room()).toBe(0);
  await act(async () => heard.get('keyboardWillChangeFrame')?.({ endCoordinates: { screenY: 508 } }));
  expect(room()).toBe(100 + 664 - 508);
  await act(async () => heard.get('keyboardWillHide')?.({ endCoordinates: { screenY: 844 } }));
  expect(room()).toBe(0);
});
