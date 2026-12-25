import { type ComponentRef, useCallback, useEffect, useRef } from 'react';
import { Keyboard, Platform, type ScrollView, TextInput } from 'react-native';

import { Space } from '@/constants/maple';
import { prefersReducedMotion } from '@/lib/motion';

type Scroll = ComponentRef<typeof ScrollView>;

/**
 * Keeps the whole box a person types in above the iPhone's keyboard. The page's automaticallyAdjustKeyboardInsets makes
 * the room and shows the line with the cursor when the keyboard opens; this shows the rest of the box, and follows it as
 * the answer grows. A box in a pop-up over the page is not the page's, and moves nothing.
 */
export function useTypingInView() {
  const page = useRef<Scroll | null>(null);
  const offset = useRef(0);
  /** Where the keyboard starts on the screen, or null while it is away. */
  const keyboard = useRef<number | null>(null);

  const look = useCallback(() => {
    const top = keyboard.current;
    if (top === null) return;
    const scroll = page.current;
    const input = TextInput.State.currentlyFocusedInput();
    const inside = scroll?.getInnerViewRef();
    if (!scroll || !input || !inside) return;
    scroll.measureInWindow((_x, pageTop) => {
      input.measureLayout(
        inside,
        (_left, boxTop, _width, height) => {
          const start = boxTop + height + Space.sm - (top - pageTop);
          if (start > offset.current) scroll.scrollTo({ y: start, animated: !prefersReducedMotion() });
        },
        () => undefined,
      );
    });
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    const shown = Keyboard.addListener('keyboardDidShow', (e) => {
      keyboard.current = e.endCoordinates.screenY;
      look();
    });
    const gone = Keyboard.addListener('keyboardWillHide', () => {
      keyboard.current = null;
    });
    return () => {
      shown.remove();
      gone.remove();
    };
  }, [look]);

  return {
    /** Takes the page's scroll. */
    take: useCallback((scroll: Scroll | null) => {
      page.current = scroll;
    }, []),
    /** Notes how far down the page is. */
    scrolled: useCallback((y: number) => {
      offset.current = y;
    }, []),
    /** Looks again: the page's length changed, or another box was opened. */
    look,
  };
}
