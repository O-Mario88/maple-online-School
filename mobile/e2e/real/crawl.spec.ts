/**
 * Gate G3 (no reachable placeholder) and the page-error count: every route, opened by URL as the
 * person it belongs to, on the real build, at desktop and phone width. Port of the audit's route crawl
 * (specialist/04a-route-crawl.md). Counts per width: "Coming soon" screens, crashes, not-found pages,
 * the "isn't part of your account" notice shown to the page's own owner, error messages, and uncaught
 * page errors. Which route showed what is kept in test-results/real/crawl.<width>.pages.json.
 */
import { test } from '@playwright/test';

import { DESKTOP, holdToLimits, inspect, keepWhere, PHONE, type Role, settle, shown, signIn } from './kit';
import routes from './routes.json';

const ROLES: readonly Role[] = ['NONE', 'STUDENT', 'TEACHER', 'PARENT', 'INSTITUTION', 'ADMIN'];

for (const [width, options] of [['desktop', DESKTOP], ['phone', PHONE]] as const) {
  test(`every route as its owner (${width})`, async ({ browser }) => {
    test.setTimeout(60 * 60_000);
    const totals = { comingSoon: 0, crash: 0, notFound: 0, roleNotice: 0, errorMessage: 0, pageErrors: 0 };
    // The states each route showed, and its uncaught errors, so a change between runs names its route.
    const where: Record<string, unknown> = {};
    for (const role of ROLES) {
      const context = await browser.newContext(options);
      const page = await context.newPage();
      let errors = 0;
      // Each uncaught error's message, under the route that was open when it was thrown.
      let at = '/sign-in';
      page.on('pageerror', (e) => {
        errors += 1;
        const key = `${role} ${at} pageErrors`;
        where[key] = [...((where[key] as string[] | undefined) ?? []), e.message.split('\n')[0]];
      });
      await signIn(page, role);
      errors = 0; // errors on the sign-in step belong to /sign-in, which is crawled as its own route
      delete where[`${role} /sign-in pageErrors`];
      for (const r of routes.filter((x) => x.role === role)) {
        at = r.url;
        await page.goto(r.url);
        await settle(page);
        const s = await inspect(page);
        const states = shown(s);
        if (states.length > 0) where[`${role} ${r.url}`] = states;
        totals.comingSoon += Number(s.comingSoon);
        totals.crash += Number(s.crash);
        totals.notFound += Number(s.notFound);
        totals.roleNotice += Number(s.roleNotice);
        totals.errorMessage += Number(s.errorMessage);
      }
      totals.pageErrors += errors;
      await context.close();
    }
    keepWhere(`crawl.${width}`, where);
    holdToLimits(`crawl.${width}`, totals, { noisy: ['pageErrors'] });
  });
}
