import { useEffect } from 'react';
import { Linking, Platform } from 'react-native';

import { drawsWhileRestoring } from '@/lib/landing';

import { linkOpened } from './after-sign-in';

/** Expo Go puts the page after "/--/"; a web link has Maple's address first; maple:// starts with the page itself. */
const EXPO_GO = /^exps?:\/\/[^/]*(?:\/--)?/;
const WEB = /^https?:\/\/[^/?#]*/;
const APP = /^[a-z][a-z0-9+.-]*:\/\//i;

/** The page of Maple a link opens, with its query: "/learn/plan?tab=goals". */
export function pageOfLink(url: string): string {
  const start = [EXPO_GO, WEB, APP].find((form) => form.test(url));
  const page = start ? url.replace(start, '') : url;
  return `/${page.replace(/^\/+/, '')}`;
}

/**
 * Keeps the page of a link opened while nobody is signed in, so that signing in goes to it. On the web a link always
 * starts Maple, which reads its page then (app/_layout). The phone apps are often open already, on the sign-in page,
 * and the router drops a page that needs an account without anything else seeing it.
 */
export function useLinksWhileSignedOut(signedOut: boolean): void {
  useEffect(() => {
    if (!signedOut || Platform.OS === 'web') return;
    const links = Linking.addEventListener('url', ({ url }) => {
      const page = pageOfLink(url);
      if (page !== '/' && !drawsWhileRestoring(page)) linkOpened(page);
    });
    return () => links.remove();
  }, [signedOut]);
}
