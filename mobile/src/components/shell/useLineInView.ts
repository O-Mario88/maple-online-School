import { type ComponentRef, useContext, useEffect, useEffectEvent, useRef } from 'react';
import { Keyboard, type View } from 'react-native';

import { Space } from '@/constants/maple';
import { prefersReducedMotion } from '@/lib/motion';

import { ScrollHost } from './bring-into-view';

/** How long the page takes to give the keyboard its room, once the keyboard says it is up. */
const ROOM_MADE_MS = 150;

/**
 * Keeps the line being written in view when it is inside something the page can't see into, such as a web view as tall as
 * the work. Put `box` on what holds it, and say where the line is in the box each time the caret moves.
 */
export function useLineInView() {
  const host = useContext(ScrollHost);
  const box = useRef<ComponentRef<typeof View>>(null);
  const line = useRef<{ top: number; bottom: number } | null>(null);

  const look = () => {
    const scroll = host?.current;
    const inside = scroll?.getInnerViewRef();
    if (!scroll || !inside) return;
    scroll.measureInWindow((_x, pageTop, _width, pageHeight) => {
      inside.measureInWindow((_left, start) => {
        box.current?.measureInWindow((_at, boxTop) => {
          if (!line.current) return;
          const under = boxTop + line.current.bottom + Space.sm - (pageTop + pageHeight);
          const over = boxTop + line.current.top - Space.sm - pageTop;
          const by = under > 0 ? under : Math.min(over, 0);
          if (by !== 0) scroll.scrollTo({ y: Math.max(0, pageTop - start + by), animated: !prefersReducedMotion() });
        });
      });
    });
  };
  const lookNow = useEffectEvent(look);

  useEffect(() => {
    let wait: ReturnType<typeof setTimeout> | undefined;
    const shown = Keyboard.addListener('keyboardDidShow', () => {
      clearTimeout(wait);
      wait = setTimeout(() => lookNow(), ROOM_MADE_MS);
    });
    return () => {
      clearTimeout(wait);
      shown.remove();
    };
  }, []);

  const moved = (top: number, bottom: number) => {
    line.current = { top, bottom };
    look();
  };
  return [box, moved] as const;
}
