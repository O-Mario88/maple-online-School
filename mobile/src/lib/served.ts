/**
 * The routes a real build doesn't serve yet: each answers "Page not found" there (D2, T-06), so
 * nothing in a real build may link to one. Sample builds draw every route, so they link freely.
 * The route manifest (T-15) replaces this list with a `served` flag on each route.
 */
import type { Href } from 'expo-router';

import { MOCK_DATA } from './mock';
import { isUnbuiltPath, UNBUILT } from './unbuilt';

export { UNBUILT };

function pathOf(href: Href): string {
  const raw = typeof href === 'string' ? href : String(href.pathname);
  const path = raw.split(/[?#]/)[0];
  return path.length > 1 ? path.replace(/\/$/, '') : path;
}

/** Whether a real build serves the page a link goes to. Sample builds serve every page. */
export function isServed(href: Href, sample: boolean = MOCK_DATA): boolean {
  if (sample) return true;
  const path = pathOf(href);
  return !isUnbuiltPath(path);
}
