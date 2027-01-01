/** Tells a player that the person is leaving, before the page changes: every way out, in the app and in the browser. */
import { router } from 'expo-router';
import { AppState, BackHandler, Platform } from 'react-native';

const WAYS_OUT = ['push', 'navigate', 'replace', 'back', 'goBack', 'dismiss', 'dismissTo', 'dismissAll', 'linkTo'] as const;
type Way = (...args: unknown[]) => unknown;

/** The router's own moves, told first. Put back exactly when the player stops. */
function watchRouter(onLeave: () => void): () => void {
  const moves = router as unknown as Record<string, Way | undefined> | undefined;
  if (!moves) return () => undefined;
  const wrapped = WAYS_OUT.flatMap((name) => {
    const own = moves[name];
    if (typeof own !== 'function') return [];
    const told: Way = (...args) => {
      onLeave();
      return own(...args);
    };
    moves[name] = told;
    return [{ name, own, told }];
  });
  return () => {
    for (const { name, own, told } of wrapped) if (moves[name] === told) moves[name] = own;
  };
}

/** A link that opens over this page, rather than in a new tab or window. */
function opensHere(e: MouseEvent): boolean {
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return false;
  const link = e.target instanceof Element ? e.target.closest('a[href]') : null;
  return link !== null && link.getAttribute('target') !== '_blank';
}

function watchBrowser(onLeave: () => void): () => void {
  const onClick = (e: MouseEvent) => {
    if (opensHere(e)) onLeave();
  };
  document.addEventListener('click', onClick, true);
  window.addEventListener('popstate', onLeave, true);
  window.addEventListener('pagehide', onLeave);
  return () => {
    document.removeEventListener('click', onClick, true);
    window.removeEventListener('popstate', onLeave, true);
    window.removeEventListener('pagehide', onLeave);
  };
}

/** Android's own Back button. The page still handles it: this only hears it first. */
function watchBackButton(onLeave: () => void): () => void {
  const heard = BackHandler.addEventListener('hardwareBackPress', () => {
    onLeave();
    return false;
  });
  return () => heard.remove();
}

/** Calls `onLeave` on every way out until the returned function is called. */
export function watchLeaving(onLeave: () => void): () => void {
  const app = AppState.addEventListener('change', (state) => {
    if (state === 'background') onLeave();
  });
  const stops = [watchRouter(onLeave), Platform.OS === 'web' ? watchBrowser(onLeave) : watchBackButton(onLeave), () => app.remove()];
  return () => stops.forEach((stop) => stop());
}

/** Closes the browser's full screen and its small floating player, which outlive the page that opened them. */
export function closeBigScreens(): void {
  if (Platform.OS !== 'web') return;
  if (document.pictureInPictureElement) void document.exitPictureInPicture().catch(() => undefined);
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
}
