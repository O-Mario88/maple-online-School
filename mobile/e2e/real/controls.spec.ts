/**
 * Gate G4 (no dead or misleading control), automated half: every distinct control on the served
 * pages, as the page's owner at desktop width, pressed once on a fresh load. Port of the audit's
 * exercise scripts (evidence/<portal>-controls/scripts/exercise.mjs). Writes are aborted, so nothing
 * is saved. Links are exercised too: pressing one follows it.
 *
 * Counts controls that did nothing visible, or led to "Coming soon", the wrong-role notice, a crash
 * or a not-found page. "Misleading" and "works but not kept" need a person's judgement and stay with
 * the audit re-check and the toast guard (design-system.test.ts). Which control led where is kept in
 * test-results/real/controls.desktop.pages.json.
 */
import { type Page, test } from '@playwright/test';

import { byRole, DESKTOP, holdToLimits, inspect, keepWhere, settle, signIn } from './kit';
import served from './served.json';

const SKIP_LABEL = /^(Sign out|Log out|Switch account)$/i;
const WATCH_MS = 2_000;

interface Control {
  i: number;
  role: string;
  label: string;
}

/** Tags each visible, enabled control with data-lc and lists them. Text fields are left out. */
function controls(page: Page): Promise<Control[]> {
  return page.evaluate(() => {
    const SEL = 'a,button,[role=button],[role=link],[role=tab],[role=menuitem],[role=checkbox],[role=switch],[role=radio],[role=option]';
    return [...document.querySelectorAll(SEL)].flatMap((el, i) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      const visible = r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && !el.closest('[aria-hidden=true]');
      const disabled = (el as HTMLButtonElement).disabled === true || el.getAttribute('aria-disabled') === 'true';
      if (!visible || disabled) return [];
      el.setAttribute('data-lc', String(i));
      const label = (el.getAttribute('aria-label') || (el as HTMLElement).innerText || el.getAttribute('title') || '').replace(/\s+/g, ' ').trim().slice(0, 90);
      return [{ i, role: el.getAttribute('role') || el.tagName.toLowerCase(), label }];
    });
  });
}

const snapshot = (page: Page) =>
  page.evaluate(() => ({
    path: location.pathname + location.search,
    text: document.body.innerText,
    dialogs: [...document.querySelectorAll('[role=dialog],[aria-modal=true]')].filter((d) => d.getBoundingClientRect().height > 0).length,
    live: [...document.querySelectorAll('[aria-live]')].map((e) => (e as HTMLElement).innerText.trim()).join(' / '),
  }));

test('every control on the served pages responds (desktop)', async ({ browser }) => {
  test.setTimeout(150 * 60_000);
  let pressed = 0;
  const totals = { nothing: 0, comingSoon: 0, roleNotice: 0, crash: 0, notFound: 0 };
  // Each counted control, by what it led to, so a change between runs names its control.
  const where: Record<string, string[]> = { nothing: [], comingSoon: [], roleNotice: [], crash: [], notFound: [] };
  for (const [role, pages] of byRole(served)) {
    const context = await browser.newContext(DESKTOP);
    const page = await context.newPage();
    // Links that open a new tab: close the tab, the press still counts as a response.
    context.on('page', (opened) => {
      if (opened !== page) void opened.close().catch(() => {});
    });
    page.on('dialog', (d) => void d.dismiss().catch(() => {}));
    let writes = 0;
    await page.route('**/api/v1/**', (route) => {
      const r = route.request();
      if (r.method() === 'GET' || r.url().includes('/auth/')) return route.continue();
      writes += 1;
      return route.abort('failed');
    });
    await signIn(page, role);
    const seen = new Set<string>();
    for (const p of pages) {
      await page.goto(p.url);
      await settle(page);
      const todo = (await controls(page)).filter((c) => c.label && !SKIP_LABEL.test(c.label) && !seen.has(`${c.role}|${c.label}`));
      for (const c of todo) {
        seen.add(`${c.role}|${c.label}`);
        const match = (await controls(page)).find((x) => x.role === c.role && x.label === c.label);
        if (!match) continue; // it only appears after another control is pressed
        pressed += 1;
        const before = await snapshot(page);
        writes = 0;
        let live = '';
        try {
          await page.locator(`[data-lc="${match.i}"]`).click({ timeout: 4_000 });
          for (let t = 0; t < WATCH_MS / 250; t++) {
            await page.waitForTimeout(250);
            const now = await page.evaluate(() => [...document.querySelectorAll('[aria-live]')].map((e) => (e as HTMLElement).innerText.trim()).join(' / ')).catch(() => '');
            if (now !== before.live) live = now;
          }
          await settle(page, 5_000);
        } catch {
          // Covered or detached: counted below as doing nothing visible.
        }
        const after = await snapshot(page).catch(() => before);
        const state = await inspect(page).catch(() => null);
        const reacted = after.path !== before.path || after.text !== before.text || after.dialogs !== before.dialogs || live !== '' || writes > 0;
        const found = {
          nothing: !reacted,
          comingSoon: Boolean(state?.comingSoon),
          roleNotice: Boolean(state?.roleNotice),
          crash: Boolean(state?.crash),
          notFound: Boolean(state?.notFound),
        };
        for (const key of Object.keys(found) as (keyof typeof found)[]) {
          if (!found[key]) continue;
          totals[key] += 1;
          where[key].push(`${role} ${p.url} | ${c.role} "${c.label}"`);
        }
        await page.goto(p.url); // a clean page for the next control
        await settle(page);
      }
    }
    await context.close();
  }
  test.info().annotations.push({ type: 'controls pressed', description: String(pressed) });
  keepWhere('controls.desktop', where);
  holdToLimits('controls.desktop', totals, { noisy: ['nothing'] });
});
