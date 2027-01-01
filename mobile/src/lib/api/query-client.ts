import { focusManager, onlineManager, QueryClient } from '@tanstack/react-query';
import { AppState } from 'react-native';

const whenOnline = () => onlineManager.isOnline();

/**
 * How the whole app reads and saves. By default a request made with no connection waits, so a button spins for ever and
 * the save sends itself later, when the person may have changed their mind. Here it is tried and fails, and the page can
 * say so. What a page already has is left alone until the connection is back, then read again.
 */
export function mapleQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: 1, networkMode: 'always', refetchOnMount: whenOnline, refetchOnWindowFocus: whenOnline, refetchOnReconnect: true },
      mutations: { networkMode: 'always' },
    },
  });
}

/** In the phone apps, tells the pages when the person has left the app and come back, as a browser tab already does, so they read again. */
export function readAgainOnReturn(): () => void {
  const turned = AppState.addEventListener('change', (state) => {
    if (state === 'background') focusManager.setFocused(false);
    else if (!focusManager.isFocused()) focusManager.setFocused(true);
  });
  return () => turned.remove();
}
