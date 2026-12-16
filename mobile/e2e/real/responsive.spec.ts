/**
 * Gate G15 (responsive): every served page, freshly loaded at the narrowest phone, a tablet and a wide
 * screen (390 and 1440 are covered by axe.spec.ts). Counts pages that scroll sideways and text blocks
 * collapsed to one letter per line; the collapse shows only on a fresh load, so each width reloads.
 */
import { test } from '@playwright/test';

import { byRole, holdToLimits, layout, settle, signIn } from './kit';
import served from './served.json';

const WIDTHS = [
  { name: '320', viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true },
  { name: '768', viewport: { width: 768, height: 1024 }, isMobile: true, hasTouch: true },
  { name: '1920', viewport: { width: 1920, height: 1080 } },
] as const;

for (const { name, ...options } of WIDTHS) {
  test(`served pages fit at ${name} px`, async ({ browser }) => {
    test.setTimeout(45 * 60_000);
    const totals = { overflow: 0, collapsedText: 0 };
    for (const [role, pages] of byRole(served)) {
      const context = await browser.newContext(options);
      const page = await context.newPage();
      await signIn(page, role);
      for (const p of pages) {
        await page.goto(p.url);
        await settle(page);
        const l = await layout(page);
        totals.overflow += Number(l.overflow);
        totals.collapsedText += l.collapsedText;
      }
      await context.close();
    }
    holdToLimits(`responsive.${name}`, totals);
  });
}
