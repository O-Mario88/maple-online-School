import { useEffect } from 'react';

/** Names a web part inside the phone apps (an Expo DOM component), for screen readers: without it they read its file's name. */
export function useDomTitle(title: string) {
  useEffect(() => {
    document.title = title;
  }, [title]);
}
