/**
 * The page-quality gates from the Nov 2026 audit, on the key pages of every portal (sample-data build):
 * one h1 per page, no sideways scroll on a 320px phone, and no label cut off with "…" on a desktop.
 *
 * Two more gates are limits that can only come down (e2e/quality-limits.json): text drawn smaller than
 * 12px on a desktop (the scaled reference pages draw much of their text that small) and labels cut off
 * on a 320px phone. A page fails if it gets worse; when a page gets better, lower its limit to keep the
 * gain (QUALITY_RECORD=1 writes today's counts to test-results/quality-counts.json).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { expect, type Page, test } from '@playwright/test';

/** The audit's target: no text smaller than this on screen. */
const MIN_TEXT_PX = 12;
/** How long a page is left between two looks at whether it is still drawing. */
const SETTLE_MS = 200;
/** cutOnDesktop: labels an approved design itself ends in "…" on a desktop (such as the library's book cards). */
const LIMITS: Record<string, { tinyText: number; cutAt320: number; cutOnDesktop?: number }> = JSON.parse(readFileSync(path.join(__dirname, 'quality-limits.json'), 'utf8'));
const recorded: Record<string, { tinyText: number; cutAt320: number; cutLabels?: string[] }> = {};

/** The audit's key pages, each in the role that sees it. */
const PAGES: readonly string[] = [
  '/welcome',
  '/schools/pricing',
  '/?as=learner',
  '/learn/library?as=learner',
  '/learn/careers?as=learner',
  '/learn/plan?as=learner',
  '/learn/lessons?as=learner',
  '/?as=teacher',
  '/teach/studio?as=teacher',
  '/?as=school',
  '/admin/finance/fees?as=school',
  '/admin/finance/ledger?as=school',
  '/?as=parent',
  '/command/overview?as=command',
];

/** Waits until the page has drawn its content (the dev server bundles each page on first visit). */
async function open(page: Page, url: string): Promise<void> {
  await page.goto(url);
  await expect.poll(() => page.evaluate(() => document.body.innerText.length), { timeout: 120_000 }).toBeGreaterThan(200);
  await expect(page.getByText(/^Bundling/)).toHaveCount(0);
  // The page itself, in the role the address names, not the notice for a page outside the role.
  await expect(page.getByText("This page isn't part of your account").filter({ visible: true })).toHaveCount(0);
  await settle(page);
}

/** Waits until nothing more is drawn: parts of a page load just after it (the home page's sample lesson), and a count read before them is too low. */
async function settle(page: Page): Promise<void> {
  await page.waitForLoadState('networkidle');
  let before = -1;
  let same = 0;
  await expect
    .poll(
      async () => {
        const now = await page.evaluate(() => document.querySelectorAll('body *').length);
        same = now === before ? same + 1 : 0;
        before = now;
        return same;
      },
      { intervals: [SETTLE_MS], timeout: 30_000 },
    )
    .toBeGreaterThanOrEqual(2);
}

/** Visible text that the browser is cutting off with "…" (one line or a line clamp). */
function cutLabels(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll('body *')]
      .filter((el) => el.checkVisibility() && [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim()))
      .filter((el) => {
        const cs = getComputedStyle(el);
        const clipped = cs.textOverflow === 'ellipsis' || cs.webkitLineClamp !== 'none';
        return clipped && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1);
      })
      .map((el) => el.textContent?.trim().slice(0, 40) ?? ''),
  );
}

/** Visible text drawn smaller than MIN_TEXT_PX on screen: its font size times the scale it is drawn at. */
function tinyText(page: Page, min: number): Promise<string[]> {
  return page.evaluate((minPx) =>
    [...document.querySelectorAll('body *')]
      .filter((el) => el.checkVisibility() && [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim()))
      .filter((el) => {
        const h = (el as HTMLElement).offsetHeight;
        if (!h) return false;
        const scale = el.getBoundingClientRect().height / h;
        return parseFloat(getComputedStyle(el).fontSize) * scale < minPx - 0.01;
      })
      .map((el) => el.textContent?.trim().slice(0, 30) ?? ''),
  min);
}

function headingOnes(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll('h1,[role=heading][aria-level="1"]')].filter((el) => el.checkVisibility()).map((el) => el.textContent?.trim().slice(0, 40) ?? ''),
  );
}

for (const url of PAGES) {
  test.describe(url, () => {
    test('draws no more text under 12px, and cuts off no more labels on a phone, than its limit', async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await open(page, url);
      const tinyNames = await tinyText(page, MIN_TEXT_PX);
      const tiny = tinyNames.length;
      await page.setViewportSize({ width: 320, height: 800 });
      await open(page, url);
      const cutNames = await cutLabels(page);
      const cut = cutNames.length;
      recorded[url] = { tinyText: tiny, cutAt320: cut, ...(cut ? { cutLabels: cutNames } : {}) };
      const limit = LIMITS[url] ?? { tinyText: 0, cutAt320: 0 };
      if (!process.env.QUALITY_RECORD) {
        expect(tiny, `text under ${MIN_TEXT_PX}px at 1440px (limit ${limit.tinyText}): ${[...new Set(tinyNames)].join(' | ')}`).toBeLessThanOrEqual(limit.tinyText);
        expect(cut, `labels cut off at 320px (limit ${limit.cutAt320}): ${cutNames.join(' | ')}`).toBeLessThanOrEqual(limit.cutAt320);
      }
    });

    test('on a desktop it has one h1 and no label is cut off', async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await open(page, url);
      expect(await headingOnes(page), 'the h1s on this page').toHaveLength(1);
      const allowed = LIMITS[url]?.cutOnDesktop ?? 0;
      const desktopCut = async (width: number) => {
        const cut = await cutLabels(page);
        if (allowed) expect(cut.length, `labels cut off at ${width}px (limit ${allowed}, the design's own)`).toBeLessThanOrEqual(allowed);
        else expect(cut, `labels cut off at ${width}px`).toEqual([]);
      };
      await desktopCut(1440);
      await page.setViewportSize({ width: 1024, height: 900 });
      await open(page, url);
      await desktopCut(1024);
    });

    test('on a 320px phone it has one h1 and nothing scrolls sideways', async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 800 });
      await open(page, url);
      expect(await headingOnes(page), 'the h1s on this page').toHaveLength(1);
      const width = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(width, 'the page is wider than the phone').toBeLessThanOrEqual(320);
    });
  });
}

test("the learner's top menu shows at most seven pages, each read out by the label it shows", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 900 });
  await open(page, '/?as=learner');
  const tabs = await page.evaluate(() =>
    // The top bar is the page's first tab strip (pages have their own further down).
    [...([...document.querySelectorAll('[role=tablist]')].find((l) => l.checkVisibility())?.querySelectorAll('[role=tab]') ?? [])]
      .filter((el) => el.checkVisibility())
      .map((el) => ({ name: el.getAttribute('aria-label') ?? '', shown: (el as HTMLElement).innerText.trim() })),
  );
  expect(tabs.length).toBeGreaterThan(3);
  expect(tabs.length).toBeLessThanOrEqual(7);
  for (const t of tabs) expect(t.name, `the "${t.shown}" tab`).toBe(t.shown);
});

test.afterAll(() => {
  if (!process.env.QUALITY_RECORD) return;
  const dir = path.join(__dirname, '..', 'test-results');
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, 'quality-counts.json'), `${JSON.stringify(recorded, null, 2)}\n`);
});
