/**
 * Where a signed-out visitor who opens a signed-in address (such as /) lands.
 * On the web that's the public homepage, the site's front door, once it has its
 * content (it is drawn from design data until the API serves it; without that it
 * only says "Coming soon"). The phone apps open straight on sign-in, since nobody
 * installs the app to read the homepage.
 */
export function signedOutLanding(os: string, homepage: boolean): 'welcome' | 'sign-in' {
  return os === 'web' && homepage ? 'welcome' : 'sign-in';
}

type Status = 'restoring' | 'signedOut' | 'signedIn';

/**
 * Whether to open the dashboard: right after someone signs in (or signs up). Otherwise the app falls
 * back to its anchor page, which on the web is the public homepage. A session restored at start-up
 * stays on the address it was opened at.
 */
export function goesHomeOnSignIn(prev: Status | undefined, next: Status): boolean {
  return prev === 'signedOut' && next === 'signedIn';
}

/**
 * The first part of every address anyone can open, signed in or not: the public pages and the
 * sign-in pages registered in app/_layout.tsx outside the (app) group. Teacher storefronts are /@handle.
 */
const OPEN_TO_EVERYONE = new Set([
  'welcome', 'sign-in', 'sign-up', 'forgot-password', 'activate', 'reset-password',
  'courses', 'universities', 'explore', 'schools', 'p', 'pay', 'shorts', 'live', 'past-papers',
  'event', 'digest', 'verify', 'help', 'get-started', 'qr-sign-in', 'qr-login', 'consent',
  'guardian-consent', 'claim-child', 'pricing', 'curriculums', 'teachers', 'about', 'terms', 'privacy',
]);

/**
 * Whether a page draws while the saved session is still being checked. Pages anyone can open draw
 * at once, so the web server sends them with their content instead of an empty page. Signed-in
 * pages wait: drawn early, they would send a returning user to sign-in before the session loads.
 */
export function drawsWhileRestoring(path: string): boolean {
  const first = path.split(/[?#]/)[0].split('/').find(Boolean);
  if (!first) return false;
  return first.startsWith('@') || OPEN_TO_EVERYONE.has(first);
}
