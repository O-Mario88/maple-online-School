import { useEffect, useSyncExternalStore } from 'react';

import { pageTitle } from '@/lib/page-title';

/**
 * Where to go once someone signs in: the link they opened that needs an account first (such as a class's join link),
 * or the page they were on when their sign-in ran out. Kept for this visit only and used once: signing in later opens
 * the dashboard as usual.
 */
interface Return {
  path: string;
  /** Set when the sign-in ran out there: what the sign-in page says about it. */
  ranOut?: RanOut;
}

export interface RanOut {
  /** The page's name; null for the person's home. */
  page: string | null;
  /** Something they wrote that Maple doesn't have yet is on this device. */
  kept: boolean;
  /** Who it was. Somebody else signing in goes to their own home. */
  person?: number;
}

let next: Return | null = null;
let here = '/';
const names = new Map<string, string>();
const listeners = new Set<() => void>();

function setNext(to: Return | null): void {
  next = to;
  listeners.forEach((fn) => fn());
}

/** Only the app's own pages, so a link can't send someone who has just signed in to another site. */
const ownPage = (path: string) => /^\/(?![/\\])/.test(path);
const withoutQuery = (path: string) => path.split(/[?#]/)[0];

export function openAfterSignIn(path: string): void {
  setNext(ownPage(path) ? { path } : null);
}

/** A visitor who isn't signed in opened a signed-in page. Where a sign-in ran out comes first: it says why as well. */
export function linkOpened(path: string): void {
  if (!next?.ranOut) openAfterSignIn(path);
}

export function takeAfterSignIn(): string | null {
  const path = next?.path ?? null;
  setNext(null);
  return path;
}

/** Signing out on purpose leaves nothing to go back to: the next person at this device starts at their own home. */
export function forgetAfterSignIn(): void {
  names.clear();
  setNext(null);
}

/** The signed-in page now on screen, with its query. */
export function pageOnScreen(href: string): void {
  here = ownPage(href) ? href : '/';
}

/** What a page opened for one record is called ("Percentages from the worksheet"), where its address can't say. */
export function namePage(path: string, name: string): void {
  names.set(path, name);
}

/** Names the page at this address while it is open. */
export function usePageName(path: string, name: string | undefined): void {
  useEffect(() => {
    if (name) namePage(path, name);
  }, [path, name]);
}

/** The sign-in ran out on the page on screen: signing in goes back to it, and the sign-in page says so. */
export function signInRanOut({ kept, person }: Omit<RanOut, 'page'>): void {
  const path = withoutQuery(here);
  const page = path === '/' ? null : (names.get(path) ?? pageTitle(path, null).split(' · ')[0]);
  setNext({ path: here, ranOut: { page, kept, person } });
}

/** Whose sign-in ran out, when that is known. */
export function whoRanOut(): number | undefined {
  return next?.ranOut?.person;
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};

/** What the sign-in page says about a sign-in that ran out, or null. */
export function useRanOut(): RanOut | null {
  return useSyncExternalStore(
    subscribe,
    () => next?.ranOut ?? null,
    () => null,
  );
}
