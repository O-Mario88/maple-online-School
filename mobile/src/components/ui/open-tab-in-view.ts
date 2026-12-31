import { type ComponentRef, useEffect, useRef } from 'react';
import { type LayoutChangeEvent, type ScrollView } from 'react-native';

/** What shows of the tab before the open one, so the row can be seen to go on. */
const TAB_PEEK = 48;

/**
 * Keeps a sideways row of tabs scrolled to its open one: give the row the first answer as its ref, and each tab
 * the second's handler. The tabs stay the same views, so the one just pressed keeps the keyboard.
 */
export function useOpenTabInView(open: string) {
  const strip = useRef<ComponentRef<typeof ScrollView>>(null);
  const lefts = useRef<Readonly<Record<string, number>>>({});
  const show = (key: string) => strip.current?.scrollTo({ x: Math.max(0, (lefts.current[key] ?? 0) - TAB_PEEK), animated: false });
  useEffect(() => {
    strip.current?.scrollTo({ x: Math.max(0, (lefts.current[open] ?? 0) - TAB_PEEK), animated: false });
  }, [open]);
  const placed = (key: string) => (e: LayoutChangeEvent) => {
    lefts.current = { ...lefts.current, [key]: e.nativeEvent.layout.x };
    if (key === open) show(key);
  };
  return [strip, placed] as const;
}
