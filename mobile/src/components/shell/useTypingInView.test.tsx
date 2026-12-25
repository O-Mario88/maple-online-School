/**
 * The whole box a person types in stays above the iPhone's keyboard, also when their answer grows by a line. The phone
 * only brings the line with the cursor into view when the keyboard opens (iPhone, 25 Dec 2026).
 */
import { act, renderHook } from '@testing-library/react-native';
import { Keyboard, Platform, TextInput } from 'react-native';

import { useTypingInView } from './useTypingInView';

type Listener = (e: { endCoordinates: { screenY: number } }) => void;
const heard = new Map<string, Listener>();
const was = Platform.OS;
const scrollTo = jest.fn();
/** The box in the page's own measure: where it starts and how tall it is; null when it is in another page or a pop-up. */
let box: { top: number; height: number } | null;

beforeEach(() => {
  Platform.OS = 'ios';
  heard.clear();
  scrollTo.mockClear();
  box = { top: 900, height: 80 };
  jest.spyOn(Keyboard, 'addListener').mockImplementation(((name: string, fn: Listener) => {
    heard.set(name, fn);
    return { remove: () => heard.delete(name) };
  }) as never);
  jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue({
    measureLayout: (_page: unknown, ok: (...n: number[]) => void, no: () => void) => (box ? ok(0, box.top, 300, box.height) : no()),
  } as never);
});
afterEach(() => {
  Platform.OS = was;
  jest.restoreAllMocks();
});

const page = { scrollTo, getInnerViewRef: () => ({}), measureInWindow: (fn: (...n: number[]) => void) => fn(0, 100, 390, 660) };

/** A page under a 100-tall top bar, scrolled to 400, so its 400–808 shows above a keyboard that starts at 508. */
async function open() {
  const hook = await renderHook(() => useTypingInView());
  await act(async () => {
    hook.result.current.take(page as never);
    hook.result.current.scrolled(400);
  });
  return hook;
}
const keyboard = () => act(async () => heard.get('keyboardDidShow')?.({ endCoordinates: { screenY: 508 } }));

test('a box under the keyboard is brought above it, with a little space', async () => {
  await open();
  await keyboard();
  // Its foot is at 980. Above the keyboard 408 of the page shows, so the page starts at 980 + space - 408.
  expect(scrollTo).toHaveBeenCalledTimes(1);
  expect(scrollTo.mock.calls[0][0].y).toBeGreaterThanOrEqual(572);
  expect(scrollTo.mock.calls[0][0].y).toBeLessThanOrEqual(596);
});

test('it follows the box as the answer grows', async () => {
  const hook = await open();
  box = { top: 600, height: 80 };
  await keyboard();
  expect(scrollTo).not.toHaveBeenCalled();
  box = { top: 600, height: 240 };
  await act(async () => hook.result.current.look());
  expect(scrollTo).toHaveBeenCalledTimes(1);
});

test('a box taller than the room keeps its foot, where the words are being added, in view', async () => {
  await open();
  box = { top: 500, height: 900 };
  await keyboard();
  expect(scrollTo.mock.calls[0][0].y).toBeGreaterThanOrEqual(1400 - 408);
});

test.each([
  ['the box is in a pop-up over the page', () => (box = null)],
  ['the box already shows', () => (box = { top: 500, height: 80 })],
])('nothing moves when %s', async (_why, arrange) => {
  await open();
  arrange();
  await keyboard();
  expect(scrollTo).not.toHaveBeenCalled();
});

test('nothing moves once the keyboard has gone', async () => {
  const hook = await open();
  box = { top: 500, height: 80 };
  await keyboard();
  await act(async () => heard.get('keyboardWillHide')?.({ endCoordinates: { screenY: 844 } }));
  box = { top: 2000, height: 80 };
  await act(async () => hook.result.current.look());
  expect(scrollTo).not.toHaveBeenCalled();
});
