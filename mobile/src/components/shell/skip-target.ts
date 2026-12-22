/**
 * Where "Skip to main content" moves focus (audit D-41, WCAG 2.4.1): the page's main scroll, which PageScroll marks
 * with MAIN_ID; else a main landmark the page draws itself; else the page's heading.
 */
export const MAIN_ID = 'main-content';

const IN_ORDER = [`#${MAIN_ID}`, '[role="main"]', 'main', 'h1', '[role="heading"][aria-level="1"]'] as const;

/** The first of the targets the page has, found with `find` (document.querySelector on the web). */
export function skipTarget<T>(find: (selector: string) => T | null): T | null {
  for (const selector of IN_ORDER) {
    const found = find(selector);
    if (found) return found;
  }
  return null;
}
