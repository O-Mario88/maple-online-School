/**
 * Where to go once someone signs in, when they opened a link that needs an account first (such as a class's join
 * link). Kept for this visit only and used once: signing in later opens the dashboard as usual.
 */
let next: string | null = null;

/** Only the app's own pages, so a link can't send someone who has just signed in to another site. */
const ownPage = (path: string) => /^\/(?![/\\])/.test(path);

export function openAfterSignIn(path: string): void {
  next = ownPage(path) ? path : null;
}

export function takeAfterSignIn(): string | null {
  const path = next;
  next = null;
  return path;
}
