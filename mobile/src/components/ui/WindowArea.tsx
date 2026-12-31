import type { ReactNode } from 'react';
import { initialWindowMetrics, type Metrics, SafeAreaProvider } from 'react-native-safe-area-context';

const NOTHING_MEASURED: Metrics = { frame: { x: 0, y: 0, width: 0, height: 0 }, insets: { top: 0, right: 0, bottom: 0, left: 0 } };

/**
 * The whole window, measured afresh, for a pop-up that fills the screen. A page inside the app's frame is told that the
 * top bar covers the notch; a pop-up opened from it lies over that bar, so it has to keep clear of the notch itself.
 * PageEdges and useSafeAreaInsets inside it read this measure.
 */
export function WindowArea({ children }: { children: ReactNode }) {
  return <SafeAreaProvider initialMetrics={initialWindowMetrics ?? NOTHING_MEASURED}>{children}</SafeAreaProvider>;
}
