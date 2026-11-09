/**
 * Gate G13 (accessibility) and part of G15 (layout): every served page, as its owner, at desktop and
 * phone width, scanned with axe-core (WCAG 2.0/2.1/2.2 A and AA). Port of the audit's sweep
 * (specialist/07-accessibility-responsive.md). Counts critical and serious nodes, pages that scroll
 * sideways, and collapsed text blocks.
 */
import { test } from '@playwright/test';

import { byRole, DESKTOP, holdToLimits, layout, PHONE, settle, signIn } from './kit';
import served from './served.json';

const AXE_PATH = require.resolve('axe-core/axe.min.js');
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

for (const [width, options] of [['desktop', DESKTOP], ['phone', PHONE]] as const) {
  test(`served pages pass axe (${width})`, async ({ browser }) => {
    test.setTimeout(40 * 60_000);
    const totals = { critical: 0, serious: 0, overflow: 0, collapsedText: 0 };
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
        await page.addScriptTag({ path: AXE_PATH });
        const impacts = await page.evaluate(async (tags) => {
          const axe = (window as unknown as { axe: { run: (c: Document, o: object) => Promise<{ violations: { impact: string | null; nodes: unknown[] }[] }> } }).axe;
          const result = await axe.run(document, { runOnly: { type: 'tag', values: tags }, resultTypes: ['violations'] });
          return result.violations.map((v) => ({ impact: v.impact, nodes: v.nodes.length }));
        }, TAGS);
        for (const v of impacts) {
          if (v.impact === 'critical') totals.critical += v.nodes;
          if (v.impact === 'serious') totals.serious += v.nodes;
        }
      }
      await context.close();
    }
    holdToLimits(`axe.${width}`, totals);
  });
}
