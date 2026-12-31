/** A short notice shows above the iPhone's keyboard: "That file was not added" came up behind it, unseen (25 Dec 2026). */
import { act, render, screen } from '@testing-library/react-native';
import { Keyboard, Platform, StyleSheet, type View } from 'react-native';
import type { ComponentProps } from 'react';

import { toast } from '@/lib/toast';

import { ToastHost } from './ToastHost';

const KEYBOARD = 336;
type Listener = (e: { endCoordinates: { height: number } }) => void;
const heard = new Map<string, Listener>();
const was = Platform.OS;

beforeEach(() => {
  jest.useFakeTimers();
  Platform.OS = 'ios';
  heard.clear();
  jest.spyOn(Keyboard, 'addListener').mockImplementation(((name: string, fn: Listener) => {
    heard.set(name, fn);
    return { remove: () => heard.delete(name) };
  }) as never);
});
afterEach(() => {
  Platform.OS = was;
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const bottom = () => StyleSheet.flatten((screen.getByText('That file was not added.').parent?.props as ComponentProps<typeof View>).style)?.bottom as number;

test('a notice is lifted above the keyboard and comes down with it', async () => {
  await render(<ToastHost />);
  await act(async () => toast('That file was not added.'));
  const usual = bottom();
  await act(async () => heard.get('keyboardWillShow')?.({ endCoordinates: { height: KEYBOARD } }));
  expect(bottom()).toBeGreaterThan(KEYBOARD);
  await act(async () => heard.get('keyboardWillHide')?.({ endCoordinates: { height: 0 } }));
  expect(bottom()).toBe(usual);
});

test('a notice lies over a pop-up, which on an iPhone is a window above the app', async () => {
  await render(<ToastHost />);
  await act(async () => toast('That file was not added.'));
  expect(JSON.stringify(screen.toJSON())).toContain('FullWindowOverlay');
});
