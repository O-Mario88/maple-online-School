import type { ReactNode } from 'react';
import { FullWindowOverlay } from 'react-native-screens';

/**
 * Above every pop-up. On an iPhone a pop-up is a window of its own over the app, so what the app draws at its root is
 * hidden under it. A screen reader isn't kept inside: what lies underneath can still be read.
 */
export function OverEverything({ children }: { children: ReactNode }) {
  return <FullWindowOverlay unstable_accessibilityContainerViewIsModal={false}>{children}</FullWindowOverlay>;
}
