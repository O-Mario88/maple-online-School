import { type ReactNode, useSyncExternalStore } from 'react';
import { type EdgeInsets, SafeAreaInsetsContext } from 'react-native-safe-area-context';

const NONE: EdgeInsets = { top: 0, right: 0, bottom: 0, left: 0 };
const SIDES = ['top', 'right', 'bottom', 'left'] as const;

/** What the browser says the notch and the home bar take from the window's own edges. */
function measure(): EdgeInsets {
  const probe = document.createElement('div');
  Object.assign(probe.style, { position: 'fixed', visibility: 'hidden', width: '0', height: '0' });
  for (const side of SIDES) probe.style.setProperty(`padding-${side}`, `env(safe-area-inset-${side})`);
  document.body.appendChild(probe);
  const given = window.getComputedStyle(probe);
  const [top, right, bottom, left] = SIDES.map((side) => parseInt(given.getPropertyValue(`padding-${side}`), 10) || 0);
  probe.remove();
  return { top, right, bottom, left };
}

let latest = NONE;
/** The same answer until it changes, as React asks of an outside value. */
function insetsNow(): EdgeInsets {
  const now = measure();
  if (SIDES.some((side) => now[side] !== latest[side])) latest = now;
  return latest;
}

function onResize(changed: () => void): () => void {
  window.addEventListener('resize', changed);
  return () => window.removeEventListener('resize', changed);
}

/**
 * The whole window for a pop-up that fills the screen, as in WindowArea.tsx. The library's own measure is taken where
 * the pop-up stands, and it is taken while the pop-up is still sliding in from below the window: it then reported a
 * home bar as tall as the screen, and the foot of every full-screen pop-up covered what it showed.
 */
export function WindowArea({ children }: { children: ReactNode }) {
  const insets = useSyncExternalStore(onResize, insetsNow, () => NONE);
  return <SafeAreaInsetsContext.Provider value={insets}>{children}</SafeAreaInsetsContext.Provider>;
}
