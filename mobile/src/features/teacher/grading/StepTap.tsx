import { type ReactNode, useEffect, useEffectEvent, useState } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';

import { Tap } from '@/components/ui/controls';

/** How often a button held down moves the mark again. */
export const HOLD_STEP_MS = 80;

/** A mark's + or −: a press moves it by one, and holding it runs it on until it is let go. */
export function StepTap({ label, onStep, style, children }: { label: string; onStep: () => void; style: StyleProp<ViewStyle>; children: ReactNode }) {
  const [held, setHeld] = useState(false);
  const again = useEffectEvent(onStep);
  useEffect(() => {
    if (!held) return undefined;
    const running = setInterval(() => again(), HOLD_STEP_MS);
    return () => clearInterval(running);
  }, [held]);
  return (
    <Tap
      label={label}
      onPress={onStep}
      onLongPress={() => setHeld(true)}
      onPressOut={() => setHeld(false)}
      style={style}>
      {children}
    </Tap>
  );
}
