/**
 * Which pages have a footer, and which kind. Every page asks, so this stays apart from what the footer says
 * (public-footer.ts), which loads with the footer itself.
 */

/** Full-screen rooms (live classes, the host console, the classroom), the gate QR scanner and the book reader have no footer. */
const NO_FOOTER_PATHS: readonly string[] = ['/teach/host', '/learn/live-room', '/admin/scan'];
// School Network is a full-screen app frame (its rail and feed), like the live rooms.
const NO_FOOTER_PREFIXES: readonly string[] = ['/teach/live-host/', '/classroom/', '/learn/library/', '/network'];

export function hasSiteFooter(path: string): boolean {
  return !NO_FOOTER_PATHS.includes(path) && !NO_FOOTER_PREFIXES.some((p) => path.startsWith(p));
}

const PUBLIC_FOOTER_PATHS: readonly string[] = [
  '/welcome', '/explore', '/schools', '/shorts', '/pricing', '/curriculums',
  '/teachers', '/about', '/terms', '/privacy', '/help', '/verify', '/get-started',
  '/event', '/digest', '/pay',
];
const PUBLIC_FOOTER_PREFIXES: readonly string[] = ['/@', '/live/', '/past-papers/', '/courses/', '/p/', '/pay/'];

/** True on public marketing/catalog pages, which show the full 4-column footer with "Stay in the Loop"; tools show a compact legal footer. */
export function isPublicFooterPath(path: string): boolean {
  return PUBLIC_FOOTER_PATHS.includes(path) || PUBLIC_FOOTER_PREFIXES.some((p) => path.startsWith(p));
}
