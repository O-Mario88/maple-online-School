/**
 * Gate G10 (navigation without blank frames): a teacher clicks every item of the desktop menu once,
 * and the page's visible text is sampled every ~25 ms. A hop is "blank" when the text falls below half
 * of both the page it left and the page it reached, i.e. only the menu is left on screen. Port of the
 * audit's navigation filmstrip (FP-002): today most first visits blank for about 300 ms.
 */
import { test } from '@playwright/test';

import { DESKTOP, holdToLimits, settle, signIn } from './kit';

const WATCH_MS = 1_500;

test('first visits from the teacher menu never blank', async ({ browser }) => {
  test.setTimeout(10 * 60_000);
  const context = await browser.newContext(DESKTOP);
  const page = await context.newPage();
  await signIn(page, 'TEACHER');
  await page.goto('/');
  await settle(page);
  const labels = (await page.getByRole('menuitem').allInnerTexts()).map((t) => t.trim()).filter(Boolean);
  let hops = 0;
  let blankHops = 0;
  for (const label of labels) {
    // A page drawn in its own approved frame (the Assignments Hub's teacher tabs) has no side menu;
    // go back to home, which has it, so every hop still starts from the menu.
    if ((await page.getByRole('menuitem', { name: label, exact: true }).count()) === 0) {
      await page.goto('/');
      await settle(page);
    }
    const before = await page.evaluate(() => document.body.innerText.length);
    const start = Date.now();
    await page.getByRole('menuitem', { name: label, exact: true }).first().click();
    const samples: number[] = [];
    while (Date.now() - start < WATCH_MS) {
      samples.push(await page.evaluate(() => document.body.innerText.length));
      await page.waitForTimeout(25);
    }
    await settle(page);
    const after = await page.evaluate(() => document.body.innerText.length);
    hops += 1;
    if (Math.min(...samples) < 0.5 * Math.min(before, after)) blankHops += 1;
  }
  await context.close();
  test.info().annotations.push({ type: 'menu hops', description: String(hops) });
  holdToLimits('navigation.teacherDesktop', { blankHops }, { noisy: ['blankHops'] });
});
