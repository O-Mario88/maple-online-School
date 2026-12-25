/**
 * The window size every screen reads, safe for the web build's server render (audit D-11).
 *
 * The web build renders each page on the server, where there is no window: react-native-web reports width and
 * height 0, so the server draws the narrow layout. A browser that hydrated with its real width drew another page
 * and React threw #418, then threw away the server's markup. Each route's code is its own file on the web, so part
 * of a page can hydrate after the rest has already switched to the real width. React's external-store hook reads
 * the server's size wherever it is hydrating, however late, and the real size everywhere else, then redraws a
 * hydrated part at the real size before the browser paints. The phone and tablet apps always read the real size.
 */
import { useSyncExternalStore } from 'react';
import { Dimensions, Platform, type ScaledSize } from 'react-native';

/** What react-native-web reports on the server, where there is no window. */
const SERVER_WINDOW: ScaledSize = { width: 0, height: 0, scale: 1, fontScale: 1 };

function subscribe(onChange: () => void): () => void {
  const subscription = Dimensions.addEventListener('change', onChange);
  return () => subscription.remove();
}

let last: ScaledSize = SERVER_WINDOW;
/** The window now, as the same object while it is unchanged (the external-store hook needs that). */
function realWindow(): ScaledSize {
  const now = Dimensions.get('window');
  const same =
    now.width === last.width && now.height === last.height && now.scale === last.scale && now.fontScale === last.fontScale;
  if (!same) last = now;
  return last;
}

/** A window-size hook for a page that is rendered on a server first (the web build) or not (the apps). */
export function windowSizeHook(serverRendered: boolean): () => ScaledSize {
  const serverSize = serverRendered ? () => SERVER_WINDOW : realWindow;
  return function useWindowSize(): ScaledSize {
    return useSyncExternalStore(subscribe, realWindow, serverSize);
  };
}

export const useWindowDimensions = windowSizeHook(Platform.OS === 'web');
