/**
 * The routes a real build doesn't serve yet: each answers "Page not found" there (D2, T-06). Kept apart
 * from served.ts with no imports, so the real-build tests (e2e/real) read the same list the app does.
 */

/** Path patterns as the route files name them; `[x]` stands for one segment. */
export const UNBUILT: readonly string[] = [
  // Old addresses that only redirect into a held page.
  '/design-system',
  // The teacher's marking workspace (Edwin's design of 24 Dec 2026): it reads and marks through the Go API, and
  // waits here for the follow-up plan, the history and the independence report to come from the API too.
  '/teach/grading/activity/[activity]',
];

function matches(pattern: string, path: string): boolean {
  const want = pattern.split('/');
  const got = path.split('/');
  return want.length === got.length && want.every((seg, i) => (seg.startsWith('[') ? got[i] !== '' : seg === got[i]));
}

/** Whether a path (no query) is one a real build doesn't serve. */
export function isUnbuiltPath(path: string): boolean {
  return UNBUILT.some((pattern) => matches(pattern, path));
}
