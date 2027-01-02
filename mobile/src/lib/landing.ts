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
/** The sign-in status, with the design sample's automatic demo learner ('demo') told apart from someone who signed in. */
export type Session = Status | 'demo';

export function sessionOf(status: Status, demo: boolean): Session {
  return status === 'signedIn' && demo ? 'demo' : status;
}

/**
 * How the app starts: a saved session is restored, or the visitor starts signed out. The design sample
 * (`sample`) signs its demo learner in when nothing is saved; after a reload the saved session is that
 * demo learner's, so it stays 'demo' and sign-in and sign-up stay open.
 */
export function startingSession(restored: boolean, sample: boolean): { session: Session; signInDemo: boolean } {
  if (sample) return { session: 'demo', signInDemo: !restored };
  return { session: restored ? 'signedIn' : 'signedOut', signInDemo: false };
}

/**
 * Whether sign-in and sign-up open: to anyone not signed in, and in the design sample, which signs every
 * visitor in as its demo learner, to that visitor too, so the top bar's Sign in and Get started reach them.
 */
export function opensSignIn(session: Session): boolean {
  return session !== 'signedIn';
}

/**
 * Whether to open the dashboard: right after someone signs in (or signs up), including over the design
 * sample's demo learner. Otherwise the app falls back to its anchor page, which on the web is the public
 * homepage. A session restored at start-up, or the demo learner starting, stays on the address it was opened at.
 */
export function goesHomeOnSignIn(prev: Session | undefined, next: Session): boolean {
  return (prev === 'signedOut' || prev === 'demo') && next === 'signedIn';
}

/**
 * The first part of every address anyone can open, signed in or not: the public pages and the
 * sign-in pages registered in app/_layout.tsx outside the (app) group. Teacher storefronts are /@handle.
 */
const OPEN_TO_EVERYONE = new Set([
  'welcome', 'sign-in', 'sign-up', 'forgot-password', 'activate', 'reset-password',
  'courses', 'universities', 'explore', 'schools', 'p', 'passport', 'pay', 'shorts', 'live', 'past-papers',
  'event', 'digest', 'verify', 'help', 'get-started', 'qr-sign-in', 'qr-login', 'consent',
  'guardian-consent', 'claim-child', 'join', 'pricing', 'curriculums', 'teachers', 'about', 'terms', 'privacy',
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

/**
 * Whether the page gives way to "Maple could not be reached" while a saved sign-in waits to be checked. Sign-in does:
 * the phone apps start there, and the person is signed in already.
 */
export function saysNotReached(path: string): boolean {
  return !drawsWhileRestoring(path) || path.split(/[?#]/)[0] === '/sign-in';
}
