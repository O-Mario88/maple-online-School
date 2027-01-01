/** Whether the screen something is drawn on is the one in front: a screen left open under another keeps running. */
import { useIsFocused } from 'expo-router';
import { createContext, type ReactNode, use } from 'react';

const InFront = createContext(true);

export const useInFront = () => use(InFront);

/** Wraps each screen of a stack. A screen in a stack that is itself under another screen is not in front either. */
export function InFrontScreen({ children }: { children: ReactNode }) {
  const outer = useInFront();
  const mine = useIsFocused();
  return <InFront value={outer && mine}>{children}</InFront>;
}
