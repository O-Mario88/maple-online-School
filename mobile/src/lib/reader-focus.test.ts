import { renderHook } from '@testing-library/react-native';

import { readerFocus, setReaderFocus, subscribeReaderFocus, useHoldReaderFocus } from './reader-focus';

describe('reader focus mode', () => {
  afterEach(() => setReaderFocus(false));

  test('starts off and tells listeners when it changes', () => {
    expect(readerFocus()).toBe(false);
    const heard: boolean[] = [];
    const stop = subscribeReaderFocus(() => heard.push(readerFocus()));
    setReaderFocus(true);
    setReaderFocus(true);
    setReaderFocus(false);
    stop();
    setReaderFocus(true);
    expect(heard).toEqual([true, false]);
  });

  test('a reader holding the screen turns it on, and turns it off when it closes', async () => {
    const view = await renderHook(({ on }: { on: boolean }) => useHoldReaderFocus(on), { initialProps: { on: true } });
    expect(readerFocus()).toBe(true);
    await view.rerender({ on: false });
    expect(readerFocus()).toBe(false);
    await view.rerender({ on: true });
    expect(readerFocus()).toBe(true);
    await view.unmount();
    expect(readerFocus()).toBe(false);
  });

  test('a reader that does not hold the screen leaves it off', async () => {
    await renderHook(() => useHoldReaderFocus(false));
    expect(readerFocus()).toBe(false);
  });
});
