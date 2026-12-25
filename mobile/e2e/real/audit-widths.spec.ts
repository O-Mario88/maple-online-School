/**
 * Platform audit (22 Dec 2026): the widths the responsive gate leaves out — a 360 px phone and a tablet held
 * landscape (1024 × 768) — measured the same way, page by page, so each count names its page. It only measures:
 * nothing is held to a limit, and it runs only when AUDIT_EXTRA is set, so the gated suite is unchanged.
 */
import { test } from '@playwright/test';

import { byRole, keepWhere, layout, settle, signIn } from './kit';
import served from './served.json';

const WIDTHS = [
  // 320 is gated already; it is measured again here only to name the page behind its one collapsed text.
  { name: '320', viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true },
  { name: '360', viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true },
  { name: '1024-landscape', viewport: { width: 1024, height: 768 }, isMobile: true, hasTouch: true },
] as const;

for (const { name, ...options } of WIDTHS) {
  test(`audit: served pages at ${name}`, async ({ browser }) => {
    test.skip(!process.env.AUDIT_EXTRA, 'Audit measurement only: set AUDIT_EXTRA to run it.');
    test.setTimeout(45 * 60_000);
    const where: Record<string, string[]> = { overflow: [], collapsedText: [] };
    for (const [role, pages] of byRole(served)) {
      const context = await browser.newContext(options);
      const page = await context.newPage();
      await signIn(page, role);
      for (const p of pages) {
        await page.goto(p.url);
        await settle(page);
        const l = await layout(page);
        if (l.overflow) where.overflow.push(`${role} ${p.url}`);
        if (l.collapsedText > 0) where.collapsedText.push(`${role} ${p.url} (${l.collapsedText})`);
      }
      await context.close();
    }
    keepWhere(`audit-widths.${name}`, where);
  });
}
