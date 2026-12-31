/**
 * Keeps the learner at the start of what they open. The steps differ in length, so "Continue" at the foot of a short one
 * used to land halfway down the next, past its heading. A step opened from below its start is brought back to it, and
 * another tab to the top of the page. Nothing moves when the start is already on screen.
 */
import { type ComponentRef, useCallback, useEffect, useRef } from 'react';
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent, ScrollView } from 'react-native';

import { Space } from '@/constants/maple';
import { prefersReducedMotion } from '@/lib/motion';

import type { PageTab, StepKey } from './activity-page';

export function useWorkInView(tab: PageTab, step: StepKey) {
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const at = useRef({ offset: 0, columns: 0, work: 0 });
  const was = useRef({ tab, step });

  useEffect(() => {
    const before = was.current;
    was.current = { tab, step };
    if (before.tab === tab && before.step === step) return;
    const start = before.tab === tab ? Math.max(0, at.current.columns + at.current.work - Space.xs) : 0;
    if (at.current.offset > start) scroller.current?.scrollTo({ y: start, animated: !prefersReducedMotion() });
  }, [tab, step]);

  const note = useCallback((change: Partial<typeof at.current>) => {
    at.current = { ...at.current, ...change };
  }, []);
  return {
    scroller,
    onScroll: useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => note({ offset: e.nativeEvent.contentOffset.y }), [note]),
    onColumns: useCallback((e: LayoutChangeEvent) => note({ columns: e.nativeEvent.layout.y }), [note]),
    onWork: useCallback((e: LayoutChangeEvent) => note({ work: e.nativeEvent.layout.y }), [note]),
  };
}
