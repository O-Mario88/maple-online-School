/**
 * Gate G11 (no wrong-role or loading flash): staff reload one of their own pages on a slow phone CPU,
 * and every animation frame is checked for the "isn't part of your account" notice. Port of the audit's
 * flash sampler (specialist/06-frontend-performance.md, FP-003 / RT-005). Today each staff role sees
 * the notice for part of every cold load, because the portal is guessed as "learner" until the account
 * loads.
 */
import { test } from '@playwright/test';

import { holdToLimits, PHONE, type Role, settle, signIn } from './kit';

const OWN_PAGE: readonly [Role, string][] = [
  ['TEACHER', '/teach/grading'],
  ['PARENT', '/family/attendance'],
  ['INSTITUTION', '/admin/attendance'],
];
const SAMPLE_MS = 6_000;
const CPU_SLOWDOWN = 4;

test('staff reloads show no wrong-role notice', async ({ browser }) => {
  test.setTimeout(10 * 60_000);
  const framesWithNotice: Record<string, number> = {};
  for (const [role, path] of OWN_PAGE) {
    const context = await browser.newContext(PHONE);
    const page = await context.newPage();
    await signIn(page, role);
    await page.goto(path);
    await settle(page);
    await page.addInitScript((sampleMs) => {
      const w = window as unknown as { __noticeFrames: number };
      w.__noticeFrames = 0;
      const end = performance.now() + sampleMs;
      const tick = () => {
        if (document.body && /isn.t part of your account/i.test(document.body.innerText)) w.__noticeFrames += 1;
        if (performance.now() < end) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }, SAMPLE_MS);
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_SLOWDOWN });
    await page.reload();
    await page.waitForTimeout(SAMPLE_MS + 500);
    framesWithNotice[role] = await page.evaluate(() => (window as unknown as { __noticeFrames: number }).__noticeFrames ?? 0);
    await context.close();
  }
  const rolesWithFlash = Object.values(framesWithNotice).filter((n) => n > 0).length;
  holdToLimits('flash', { rolesWithFlash }, { noisy: ['rolesWithFlash'] });
});
