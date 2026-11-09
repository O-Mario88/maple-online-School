/**
 * Gate G13 (accessibility) and part of G15 (layout): every served page, as its owner, at desktop and
 * phone width, scanned with axe-core (WCAG 2.0/2.1/2.2 A and AA). Port of the audit's sweep
 * (specialist/07-accessibility-responsive.md). Counts critical and serious nodes, pages that scroll
 * sideways, and collapsed text blocks. Each page is scanned until two scans in a row agree, and the
 * per-page counts are kept (test-results/real/axe.<width>.pages.json) to trace any change to its page.
 */
import { mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';

import { type Page, test } from '@playwright/test';

import { byRole, DESKTOP, holdToLimits, layout, OUT, PHONE, settle, signIn } from './kit';
import served from './served.json';

const AXE_PATH = require.resolve('axe-core/axe.min.js');
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
/** Scans a page until two scans in a row agree, so content still arriving can't change the count. */
const MAX_SCANS = 4;
const SCAN_GAP_MS = 1_000;

interface Scan {
  critical: number;
  serious: number;
  /** Nodes per failing rule, e.g. "critical:button-name": 3. */
  rules: Record<string, number>;
}

async function scan(page: Page): Promise<Scan> {
  const impacts = await page.evaluate(async (tags) => {
    const axe = (window as unknown as { axe: { run: (c: Document, o: object) => Promise<{ violations: { id: string; impact: string | null; nodes: unknown[] }[] }> } }).axe;
    const result = await axe.run(document, { runOnly: { type: 'tag', values: tags }, resultTypes: ['violations'] });
    return result.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length }));
  }, TAGS);
  const out: Scan = { critical: 0, serious: 0, rules: {} };
  for (const v of impacts) {
    if (v.impact !== 'critical' && v.impact !== 'serious') continue;
    out[v.impact] += v.nodes;
    out.rules[`${v.impact}:${v.id}`] = v.nodes;
  }
  return out;
}

async function stableScan(page: Page): Promise<Scan> {
  await page.addScriptTag({ path: AXE_PATH });
  let last = await scan(page);
  for (let i = 1; i < MAX_SCANS; i++) {
    await page.waitForTimeout(SCAN_GAP_MS);
    const next = await scan(page);
    if (JSON.stringify(next.rules) === JSON.stringify(last.rules)) return next;
    last = next;
  }
  return last;
}

for (const [width, options] of [['desktop', DESKTOP], ['phone', PHONE]] as const) {
  test(`served pages pass axe (${width})`, async ({ browser }) => {
    test.setTimeout(40 * 60_000);
    const totals = { critical: 0, serious: 0, overflow: 0, collapsedText: 0 };
    // Each page's own counts, kept beside the totals so a change between runs can be traced to its page.
    const byPage: Record<string, Record<string, number>> = {};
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
        const here = await stableScan(page);
        totals.critical += here.critical;
        totals.serious += here.serious;
        byPage[`${role} ${p.url}`] = here.rules;
      }
      await context.close();
    }
    mkdirSync(OUT, { recursive: true });
    writeFileSync(join(OUT, `axe.${width}.pages.json`), `${JSON.stringify(byPage, null, 2)}\n`);
    holdToLimits(`axe.${width}`, totals);
  });
}
