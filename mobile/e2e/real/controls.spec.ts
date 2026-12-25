/**
 * Gate G4 (no dead or misleading control), automated half: every distinct control on the served
 * pages, as the page's owner at desktop width, pressed once on a fresh load. Port of the audit's
 * exercise scripts (evidence/<portal>-controls/scripts/exercise.mjs). Writes are aborted, so nothing
 * is saved. Links are exercised too: pressing one follows it.
 *
 * One test per account, each with its own limits, so CI can run them side by side: pressed one after another, they no
 * longer fit in a job's time (`REAL_PART=TEACHER` runs one).
 *
 * A press counts as answered when the page's words, address, dialogs or announcements change, when a control's own
 * state does (ticked, chosen, opened, pressed, a field's value), when the page scrolls or the keyboard focus moves to
 * something else, or when a window, a file picker or a download opens. The tab or page already open is pressed too,
 * but rightly does nothing, so it isn't counted as doing nothing.
 *
 * Counts controls that did nothing visible, or led to "Coming soon", the wrong-role notice, a crash
 * or a not-found page. "Misleading" and "works but not kept" need a person's judgement and stay with
 * the audit re-check and the toast guard (design-system.test.ts). Which control led where is kept in
 * test-results/real/controls.desktop.<ACCOUNT>.pages.json.
 */
import { type Page, test } from '@playwright/test';

import { byRole, DESKTOP, holdToLimits, inspect, keepWhere, settle, signIn } from './kit';
import served from './served.json';

const SKIP_LABEL = /^(Sign out|Log out|Switch account)$/i;
const WATCH_MS = 2_000;
const WATCH_EVERY_MS = 250;
/** The longest one account's sweep may take; CI stops a job at 150 minutes. */
const SWEEP_MS = 140 * 60_000;

interface Control {
  i: number;
  role: string;
  label: string;
  /** The tab, choice or page that is open already: pressing it rightly changes nothing. */
  current: boolean;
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
      const role = el.getAttribute('role') || el.tagName.toLowerCase();
      const chosen = el.getAttribute('aria-selected') === 'true' || (role === 'radio' && el.getAttribute('aria-checked') === 'true');
      const here = ![null, 'false'].includes(el.getAttribute('aria-current'));
      const samePage = el.tagName === 'A' && (el as HTMLAnchorElement).href === location.href;
      return [{ i, role, label, current: chosen || here || samePage }];
    });
  });
}

/** What a person could notice on the page, to compare before and after a press. */
const snapshot = (page: Page) =>
  page.evaluate(() => {
    const STATES = ['aria-selected', 'aria-checked', 'aria-expanded', 'aria-pressed', 'aria-current', 'aria-label'];
    const all = [...document.querySelectorAll('*')];
    const focus = document.activeElement;
    return {
      path: location.pathname + location.search + location.hash,
      text: document.body.innerText,
      dialogs: [...document.querySelectorAll('[role=dialog],[aria-modal=true]')].filter((d) => d.getBoundingClientRect().height > 0).length,
      live: [...document.querySelectorAll('[aria-live]')].map((e) => (e as HTMLElement).innerText.trim()).join(' / '),
      states: all.map((e) => STATES.map((a) => e.getAttribute(a) ?? '').join(',')).filter((v) => /[^,]/.test(v)).join(';'),
      fields: [...document.querySelectorAll('input,textarea,select')].map((e) => `${(e as HTMLInputElement).type} ${(e as HTMLInputElement).value}`).join('\n'),
      scrolled: all.map((e) => (e.scrollTop || e.scrollLeft ? `${Math.round(e.scrollTop)}:${Math.round(e.scrollLeft)}` : '')).filter(Boolean).join(';') + `|${Math.round(scrollY)}`,
      focus: focus && focus !== document.body ? `${focus.tagName} ${focus.getAttribute('data-lc') ?? focus.id}` : '',
    };
  });

type Snapshot = Awaited<ReturnType<typeof snapshot>>;

/** Whether the press of control `i` changed anything a person could notice. Focus on the control itself is only the click. */
function changed(before: Snapshot, after: Snapshot, i: number): boolean {
  const focusMoved = after.focus !== before.focus && after.focus !== '' && !after.focus.endsWith(` ${i}`);
  return focusMoved || (['path', 'text', 'dialogs', 'live', 'states', 'fields', 'scrolled'] as const).some((k) => after[k] !== before[k]);
}

for (const [role, pages] of byRole(served)) {
  test(`every control on the served pages responds (desktop, ${role})`, async ({ browser }) => {
    test.setTimeout(SWEEP_MS);
    let pressed = 0;
    const totals = { nothing: 0, comingSoon: 0, roleNotice: 0, crash: 0, notFound: 0 };
    // Each counted control, by what it led to, so a change between runs names its control.
    const where: Record<string, string[]> = { nothing: [], comingSoon: [], roleNotice: [], crash: [], notFound: [] };
    const context = await browser.newContext(DESKTOP);
    const page = await context.newPage();
    // Counted per press: requests that write, and windows, file pickers and downloads that open.
    let outside = 0;
    // Links that open a new tab: close the tab, the press still counts as a response.
    context.on('page', (opened) => {
      if (opened === page) return;
      outside += 1;
      void opened.close().catch(() => {});
    });
    page.on('filechooser', () => void (outside += 1));
    page.on('download', (d) => {
      outside += 1;
      void d.cancel().catch(() => {});
    });
    page.on('dialog', (d) => {
      outside += 1;
      void d.dismiss().catch(() => {});
    });
    await page.route('**/api/v1/**', (route) => {
      const r = route.request();
      if (r.method() === 'GET' || r.url().includes('/auth/')) return route.continue();
      outside += 1;
      return route.abort('failed');
    });
    await signIn(page, role);
    const seen = new Set<string>();
    for (const p of pages) {
      await page.goto(p.url);
      await settle(page);
      const todo = (await controls(page)).filter((c) => c.label && !SKIP_LABEL.test(c.label) && !seen.has(`${c.role}|${c.label}`));
      for (const c of todo) {
        // A label repeated on the page is one control: its first is pressed.
        if (seen.has(`${c.role}|${c.label}`)) continue;
        seen.add(`${c.role}|${c.label}`);
        const match = (await controls(page)).find((x) => x.role === c.role && x.label === c.label);
        if (!match) continue; // it only appears after another control is pressed
        pressed += 1;
        const before = await snapshot(page);
        outside = 0;
        let reacted = false;
        try {
          await page.locator(`[data-lc="${match.i}"]`).click({ timeout: 4_000 });
          for (let t = 0; t < WATCH_MS / WATCH_EVERY_MS && !reacted; t++) {
            await page.waitForTimeout(WATCH_EVERY_MS);
            const now = await snapshot(page).catch(() => null);
            reacted = outside > 0 || now === null || changed(before, now, match.i);
          }
          await settle(page, 5_000);
        } catch {
          // Covered or detached: counted below as doing nothing visible.
        }
        const after = await snapshot(page).catch(() => before);
        const state = await inspect(page).catch(() => null);
        const found = {
          nothing: !(match.current || reacted || outside > 0 || changed(before, after, match.i)),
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
    test.info().annotations.push({ type: 'controls pressed', description: String(pressed) });
    const name = `controls.desktop.${role}`;
    keepWhere(name, where);
    holdToLimits(name, totals, { noisy: ['nothing'] });
  });
}
