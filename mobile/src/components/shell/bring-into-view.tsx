import { type ComponentRef, createContext, type RefObject, useContext, useRef } from 'react';
import { Platform, type ScrollView, type View } from 'react-native';

import { prefersReducedMotion } from '@/lib/motion';

type Scroll = ComponentRef<typeof ScrollView>;

/** The page's scroll, for a button on the page that goes to a part of it. */
export const ScrollHost = createContext<RefObject<Scroll | null> | null>(null);

/** Goes to a part of the page: put `ref` on the part's View and call `bring` from the button (audit A88). */
export function useBringIntoView() {
  const host = useContext(ScrollHost);
  const ref = useRef<ComponentRef<typeof View>>(null);
  const bring = () => {
    const part = ref.current;
    if (!part) return;
    const animated = !prefersReducedMotion();
    if (Platform.OS === 'web') {
      (part as unknown as HTMLElement).scrollIntoView({ behavior: animated ? 'smooth' : 'auto', block: 'start' });
      return;
    }
    const scroll = host?.current;
    const inside = scroll?.getInnerViewRef();
    if (scroll && inside) part.measureLayout(inside, (_x, y) => scroll.scrollTo({ y, animated }), () => undefined);
  };
  return [ref, bring] as const;
}
