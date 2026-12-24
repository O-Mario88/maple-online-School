/**
 * The routes a real build doesn't serve yet: each answers "Page not found" there (D2, T-06). Kept apart
 * from served.ts with no imports, so the real-build tests (e2e/real) read the same list the app does.
 */

/** Path patterns as the route files name them; `[x]` stands for one segment. */
export const UNBUILT: readonly string[] = [
  // Old addresses that only redirect into a held page.
  '/design-system',
  // Study Squads runs on the Go API; it is served once Edwin approves the screens that had no mockup (24 Dec 2026).
  '/teach/squads',
];

/**
 * Whether a real build opens the teacher's activity form drawn on 24 December 2026 in place of the earlier builder. It
 * runs on the Go API and waits for Edwin to approve its screens; a test build turns it on with EXPO_PUBLIC_ACTIVITY_FORM=on.
 */
export const ACTIVITY_FORM_SERVED: boolean = process.env.EXPO_PUBLIC_ACTIVITY_FORM === 'on';

function matches(pattern: string, path: string): boolean {
  const want = pattern.split('/');
  const got = path.split('/');
  return want.length === got.length && want.every((seg, i) => (seg.startsWith('[') ? got[i] !== '' : seg === got[i]));
}

/** Whether a path (no query) is one a real build doesn't serve. */
export function isUnbuiltPath(path: string): boolean {
  return UNBUILT.some((pattern) => matches(pattern, path));
}
