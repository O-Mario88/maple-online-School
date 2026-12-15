/**
 * Whether a book reader holds the whole screen: the reader's Full-width reading on a desk, or the phone
 * reader while a book is open. The reader sets it; the app shell reads it to hide its bars. It is not
 * in the URL: changing route params on native navigates away.
 */
import { useEffect, useSyncExternalStore } from 'react';

let focused = false;
const listeners = new Set<() => void>();

export function readerFocus(): boolean {
  return focused;
}

export function setReaderFocus(on: boolean): void {
  if (on === focused) return;
  focused = on;
  listeners.forEach((l) => l());
}

export function subscribeReaderFocus(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useReaderFocus(): boolean {
  return useSyncExternalStore(subscribeReaderFocus, readerFocus, readerFocus);
}

/** Holds the screen while `on`, and gives it back when `on` turns false or the reader closes. */
export function useHoldReaderFocus(on: boolean): void {
  useEffect(() => {
    if (!on) return undefined;
    setReaderFocus(true);
    return () => setReaderFocus(false);
  }, [on]);
}
