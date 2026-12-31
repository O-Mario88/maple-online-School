/**
 * Platform audit (22 Dec 2026): the WCAG 2.2 checks axe cannot make on its own, scripted so they can be repeated.
 * On every served page, as its owner, at desktop width, it presses Tab up to TAB_STOPS times and records:
 *  - 2.1.2 No Keyboard Trap: focus stuck on one element for TRAP_PRESSES presses in a row;
 *  - 2.4.7 Focus Visible: a stop whose outline, box shadow, border and background all look the same focused as
 *    unfocused;
 *  - 2.1.1 Keyboard: a page where Tab reaches nothing although it has buttons or links;
 *  - 2.4.2 Page Titled: an empty document title, and titles shared by several pages;
 *  - 1.3.1 / 2.4.1: main and navigation landmarks, a skip link, and the number of h1 headings.
 * It only measures and keeps the results per page; it runs only when AUDIT_EXTRA is set.
 */
import { type Page, test } from '@playwright/test';

import { byRole, DESKTOP, keepWhere, settle, signIn } from './kit';
import served from './served.json';

const TAB_STOPS = 40;
const TRAP_PRESSES = 4;
/** How long a control may take to drop its focused look: read at once, many still show it and seem not to change. */
const LOOK_SETTLES_MS = 500;

interface Stop {
  name: string;
  changed: boolean;
}

/** The focused element's name and whether focus changed how it looks. */
function focusedStop(page: Page): Promise<Stop | null> {
  return page.evaluate(async (settles) => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return null;
    const look = (s: CSSStyleDeclaration) =>
      [s.outlineStyle, s.outlineWidth, s.outlineColor, s.boxShadow, s.borderColor, s.backgroundColor, s.textDecorationLine].join('|');
    const focused = look(getComputedStyle(el));
    el.blur();
    const until = performance.now() + settles;
    let plain = look(getComputedStyle(el));
    while (plain === focused && performance.now() < until) {
      await new Promise((resolve) => setTimeout(resolve, 20));
      plain = look(getComputedStyle(el));
    }
    el.focus({ preventScroll: true });
    const name = (el.getAttribute('aria-label') ?? el.innerText ?? el.tagName).trim().replace(/\s+/g, ' ').slice(0, 40);
    return { name: `${el.tagName.toLowerCase()}:${name}`, changed: focused !== plain };
  }, LOOK_SETTLES_MS);
}

/** Controls, landmarks (1.3.1, 2.4.1), a skip link (2.4.1) and h1s on the page. */
function structure(page: Page): Promise<{ controls: number; main: number; nav: number; skipLink: boolean; h1: number }> {
  return page.evaluate(() => {
    // The page the visitor came from can stay in the document under display: none. Assistive technology
    // never reaches it, so only rendered elements count.
    const count = (selector: string) => [...document.querySelectorAll(selector)].filter((el) => el.checkVisibility()).length;
    return {
      controls: count('a[href], button, [role=button], [role=link], input, select, textarea'),
      main: count('main, [role=main]'),
      nav: count('nav, [role=navigation]'),
      skipLink: [...document.querySelectorAll('a, [role=link]')].some((a) => /skip to/i.test(a.textContent ?? '')),
      h1: count('h1, [role=heading][aria-level="1"]'),
    };
  });
}

test('audit: keyboard, focus and titles on served pages (desktop)', async ({ browser }) => {
  test.skip(!process.env.AUDIT_EXTRA, 'Audit measurement only: set AUDIT_EXTRA to run it.');
  test.setTimeout(60 * 60_000);
  const where: Record<string, unknown> = {};
  const titles: Record<string, string[]> = {};
  for (const [role, pages] of byRole(served)) {
    const context = await browser.newContext(DESKTOP);
    const page = await context.newPage();
    await signIn(page, role);
    for (const p of pages) {
      await page.goto(p.url);
      await settle(page);
      const key = `${role} ${p.url}`;
      const title = (await page.title()).trim();
      titles[title] = [...(titles[title] ?? []), key];
      const invisible: string[] = [];
      let trap: string | null = null;
      let reached = 0;
      let last = '';
      let same = 0;
      for (let i = 0; i < TAB_STOPS; i++) {
        await page.keyboard.press('Tab');
        const stop = await focusedStop(page);
        if (!stop) continue;
        reached += 1;
        if (!stop.changed && !invisible.includes(stop.name)) invisible.push(stop.name);
        same = stop.name === last ? same + 1 : 0;
        last = stop.name;
        if (same >= TRAP_PRESSES) {
          trap = stop.name;
          break;
        }
      }
      where[key] = { title, reached, ...(await structure(page)), trap, invisibleFocus: invisible };
    }
    await context.close();
  }
  where.sharedTitles = Object.fromEntries(Object.entries(titles).filter(([, keys]) => keys.length > 1));
  keepWhere('audit-keyboard.desktop', where);
});
