/**
 * Design parity, pixel by pixel (owner's directive of 9 Dec 2026, sections 20 and 23).
 *
 * The approved design build (sample data) is the baseline. For every page in e2e/design-pages.json it
 * draws the design page and the real page on the design database, signed in as the same design
 * account, at the same viewport, time zone, locale and motion settings, takes a full-page picture of
 * each and counts the pixels that differ. The pages scroll inside their own frame, so on most of them the
 * picture is the first screen. parity.spec.ts checks the controls; this checks the look.
 *
 * It needs the real build and the design API, so it skips unless PARITY_LIVE_URL is set:
 *   npm run db:design, start the design API (8088), serve a real build (8098) and a design build
 *   (NAV_TEST_PORT, 8089), then
 *   PARITY_LIVE_URL=http://localhost:8098 npx playwright test e2e/design-parity.spec.ts
 * Pictures go to test-results/design-parity/.
 *
 * e2e/design-parity-limits.json holds today's share of differing pixels per page, which may only come
 * down: a restored page is held at MAX_DIFF_PCT (antialiasing, the signed-in person's own name and
 * today's dates; the restored Command pages measure 0.1–2.2%). Never raise a limit to make a failing page pass: fix the page.
 * DESIGN_PARITY_RECORD=1 writes the measured shares next to the pictures for review, not into the limits.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { expect, type Page, test } from '@playwright/test';

const LIVE = process.env.PARITY_LIVE_URL;
const SAMPLE = process.env.PARITY_SAMPLE_URL ?? `http://localhost:${process.env.NAV_TEST_PORT ?? 8089}`;
const API = process.env.PARITY_API_URL ?? 'http://localhost:8088';
const OUT = path.join(__dirname, '..', 'test-results', 'design-parity');
const ACCOUNTS = process.env.DESIGN_ACCOUNTS_FILE ?? path.join(__dirname, '..', '..', '.local', 'design-accounts.env');

/** Share of differing pixels a restored page may still show. */
const MAX_DIFF_PCT = 2.5;
/** How far the three colour channels together may move before a pixel counts as different. */
const PIXEL_THRESHOLD = 48;
/** Long pages are compared down to this height. */
const MAX_COMPARED_HEIGHT = 4000;

type Role = 'STUDENT' | 'LEARNER_P7' | 'TEACHER' | 'PARENT' | 'INSTITUTION' | 'ONBOARDING' | 'ADMIN' | 'NONE';
/**
 * `live` is the real page's link where the real record's differs from the sample's, such as a second test school's.
 * `clock` is the sample's own moment ("2026-10-31T10:30", Kampala) for a page whose design shows what is on at a time,
 * such as a class that is live now: the real page is drawn with the browser's clock fixed there, on its own tab.
 * A time alone ("T09:00") is that time today, for a page whose sample records the seeder moves to this week.
 * `sampleClock` fixes the design build's clock the same way, for a sample dated by the calendar (a booking on a set
 * day) that the seeder moves to near today: both pages are then drawn at the same distance from it.
 * `liveWork` is the title of the seeded work a learner's assignment page shows: the database numbers it, so the real
 * page opens it by the id the learner's work list gives it, in place of the sample's number in `url` (audit D-37).
 */
type DesignPage = { route: string; url: string; role: Role; live?: string; clock?: string; sampleClock?: string; liveWork?: string };

const PAGES: readonly DesignPage[] = JSON.parse(readFileSync(path.join(__dirname, 'design-pages.json'), 'utf8'));
const LIMITS: Record<string, number> = JSON.parse(readFileSync(path.join(__dirname, 'design-parity-limits.json'), 'utf8'));
const AS: Record<Role, string | null> = {
  STUDENT: 'learner',
  // The Primary 7 test learner (seed-design levels.go), whose course is the Course sample.
  LEARNER_P7: 'learner',
  TEACHER: 'teacher',
  PARENT: 'parent',
  INSTITUTION: 'school',
  // The administrator of the new school the School Onboarding sample is setting up (seed-design onboarding.go).
  ONBOARDING: 'school',
  ADMIN: 'command',
  NONE: null,
};

/**
 * PARITY_MEASURE_ONLY records every page's share without stopping at the first over its limit (an audit compares the
 * recorded shares with the limits afterwards). It implies DESIGN_PARITY_RECORD.
 */
const MEASURE_ONLY = Boolean(process.env.PARITY_MEASURE_ONLY);

/** Widths below this draw the phone layout, as on a touch phone. */
const PHONE_BELOW = 768;

/**
 * PARITY_WIDTHS (e.g. "1440x900,1024x768,360x740") measures other widths for an audit, named "w<width>". These have
 * no limits of their own, so they are judged against MAX_DIFF_PCT. Unset, the gated desktop and phone sizes run.
 */
const SIZES: readonly { name: string; viewport: { width: number; height: number } }[] = process.env.PARITY_WIDTHS
  ? process.env.PARITY_WIDTHS.split(',').map((size) => {
      const [width, height] = size.split('x').map(Number);
      return { name: width < PHONE_BELOW ? `w${width} phone` : `w${width}`, viewport: { width, height } };
    })
  : [
      { name: 'desktop', viewport: { width: 1536, height: 1024 } },
      { name: 'phone', viewport: { width: 390, height: 844 } },
    ];

function accounts(): Record<string, string> {
  return Object.fromEntries(
    readFileSync(ACCOUNTS, 'utf8')
      .split('\n')
      .map((line) => /^([A-Z0-9_]+)=(.*)$/.exec(line.trim()))
      .filter((m): m is RegExpExecArray => m !== null)
      .map((m) => [m[1], m[2].replace(/^['"]|['"]$/g, '')]),
  );
}

/** The design API allows 10 sign-ins a minute; each role signs in once per size. */
const SIGN_IN_WAIT_MS = 61_000;
const SIGN_IN_TRIES = 3;

async function refreshToken(role: Role): Promise<string> {
  const a = accounts();
  const password = process.env.DESIGN_PASSWORD ?? a.DESIGN_PASSWORD;
  if (!password) throw new Error('Set DESIGN_PASSWORD (the password the design database was seeded with).');
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(`${API}/api/v1/auth/token/`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: a[`DESIGN_${role}_EMAIL`], password }),
    });
    if (res.status === 429 && attempt < SIGN_IN_TRIES) {
      await new Promise((r) => setTimeout(r, SIGN_IN_WAIT_MS));
      continue;
    }
    if (!res.ok) throw new Error(`The design API refused ${role}'s sign-in (${res.status}). Is it running on ${API}?`);
    return ((await res.json()) as { refresh: string }).refresh;
  }
}

/** The real address of a page whose seeded work is numbered by the database: the sample's number swapped for its id. */
async function liveAddress(p: DesignPage, refresh: string): Promise<string> {
  if (!p.liveWork) return p.live ?? p.url;
  const token = await fetch(`${API}/api/v1/auth/token/refresh/`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ refresh }),
  });
  if (!token.ok) throw new Error(`The design API refused to refresh the sign-in (${token.status}).`);
  const { access } = (await token.json()) as { access: string };
  const res = await fetch(`${API}/api/v1/learner/work/`, { headers: { authorization: `Bearer ${access}` } });
  if (!res.ok) throw new Error(`The learner's work list answered ${res.status}.`);
  const { results } = (await res.json()) as { results: { id: number; title: string }[] };
  const work = results.find((w) => w.title === p.liveWork);
  if (!work) throw new Error(`The seeded work "${p.liveWork}" is not in the learner's list: reseed the design database.`);
  return p.url.replace(/\/\d+(?=\/|$)/, `/${work.id}`);
}

async function settle(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() => document.body.innerText.length), { timeout: 120_000 }).toBeGreaterThan(150);
  await page.waitForLoadState('networkidle');
  await expect(page.getByText(/^(Bundling|Loading)/).filter({ visible: true })).toHaveCount(0);
}

/** Percentage of the picture that differs: differing pixels over the overlap, or the height gap if larger. */
function diffPct(page: Page, a: Buffer, b: Buffer): Promise<number> {
  // The browser decodes both pictures, so the test needs no image library.
  return page.evaluate(
    async ({ a64, b64, threshold, maxHeight }) => {
      const load = async (data: string) => createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
      const [A, B] = await Promise.all([load(a64), load(b64)]);
      const w = Math.min(A.width, B.width);
      const h = Math.min(A.height, B.height, maxHeight);
      const pixels = (img: ImageBitmap) => {
        const canvas = new OffscreenCanvas(w, h);
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('No 2D canvas to compare the pictures on.');
        ctx.drawImage(img, 0, 0);
        return ctx.getImageData(0, 0, w, h).data;
      };
      const pa = pixels(A);
      const pb = pixels(B);
      let differing = 0;
      for (let i = 0; i < pa.length; i += 4)
        if (Math.abs(pa[i] - pb[i]) + Math.abs(pa[i + 1] - pb[i + 1]) + Math.abs(pa[i + 2] - pb[i + 2]) > threshold) differing++;
      // A page much taller or shorter than its design has a changed layout, whatever the overlap shows.
      const heightGap = Math.abs(A.height - B.height) / Math.max(A.height, B.height);
      return Math.max((100 * differing) / (w * h), 100 * heightGap);
    },
    { a64: a.toString('base64'), b64: b.toString('base64'), threshold: PIXEL_THRESHOLD, maxHeight: MAX_COMPARED_HEIGHT },
  );
}

const measured: Record<string, number> = {};

for (const size of SIZES)
  for (const role of [...new Set(PAGES.map((p) => p.role))])
    test.describe(`approved design and real page look the same: ${role.toLowerCase()} (${size.name})`, () => {
      test.skip(!LIVE, 'Set PARITY_LIVE_URL to a real build on the design database (see the header).');
      test.describe.configure({ mode: 'serial' });
      let sample: Page;
      let live: Page;
      const contextOptions = {
        viewport: size.viewport,
        deviceScaleFactor: 1,
        timezoneId: 'Africa/Kampala',
        locale: 'en-GB',
        reducedMotion: 'reduce' as const,
        ...(size.name.endsWith('phone') ? { isMobile: true, hasTouch: true } : {}),
      };
      /** A real-build tab signed in with a refresh token of its own (a token used twice ends its session). */
      const signedIn = async (tab: Page, refresh: string | null) => {
        if (refresh === null) return;
        await tab.goto(`${LIVE}/sign-in`);
        await settle(tab);
        await tab.evaluate((t) => sessionStorage.setItem('maple.refresh', t), refresh);
      };

      /** A tab of its own whose clock stays at the moment given (Kampala). */
      const fixedTab = async (moment: string) => {
        const browser = sample.context().browser();
        if (!browser) throw new Error('No browser to open a tab at the sample moment in.');
        const tab = await (await browser.newContext(contextOptions)).newPage();
        const day = moment.startsWith('T') ? new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10) : '';
        await tab.clock.setFixedTime(new Date(`${day}${moment}:00+03:00`));
        return tab;
      };
      /** A signed-in real-build tab of its own whose clock stays at the moment given. */
      const clockedTab = async (moment: string) => {
        const tab = await fixedTab(moment);
        await signedIn(tab, role === 'NONE' ? null : await refreshToken(role));
        return tab;
      };

      test.beforeAll(async ({ browser }) => {
        const ctx = await browser.newContext(contextOptions);
        sample = await ctx.newPage();
        live = await ctx.newPage();
        if (role === 'NONE') return;
        await signedIn(live, await refreshToken(role));
      });

      for (const p of PAGES.filter((x) => x.role === role)) {
        const key = `${p.url} ${role}${size.name === 'desktop' ? '' : ` (${size.name})`}`;
        test(key, async () => {
          mkdirSync(OUT, { recursive: true });
          const slug = `${p.url.replace(/\W+/g, '-').replace(/^-|-$/g, '') || 'home'}-${role.toLowerCase()}-${size.name}`;
          const as = AS[role];
          const design = p.sampleClock ? await fixedTab(p.sampleClock) : sample;
          await design.goto(`${SAMPLE}${p.url}${as ? `${p.url.includes('?') ? '&' : '?'}as=${as}` : ''}`);
          if (MEASURE_ONLY) {
            // A design page that never fills is recorded as -2.
            const drawn = await settle(design).then(() => true, () => false);
            if (!drawn) {
              measured[key] = -2;
              if (design !== sample) await design.context().close();
              return;
            }
          } else await settle(design);
          const a = await design.screenshot({ fullPage: true, path: path.join(OUT, `${slug}-design.png`) });
          if (design !== sample) await design.context().close();
          // A page at the sample's moment gets a tab of its own, so the fixed clock stays off the other pages.
          const tab = p.clock ? await clockedTab(p.clock) : live;
          await tab.goto(`${LIVE}${p.liveWork ? await liveAddress(p, await refreshToken(role)) : (p.live ?? p.url)}`);
          if (MEASURE_ONLY) {
            // An audit run measures every page: a real page that never fills is recorded as -1, not stopped on.
            const filled = await settle(tab).then(() => true, () => false);
            if (!filled) {
              measured[key] = -1;
              if (tab !== live) await tab.context().close();
              return;
            }
          } else await settle(tab);
          const b = await tab.screenshot({ fullPage: true, path: path.join(OUT, `${slug}-live.png`) });
          const pct = Math.round((await diffPct(tab, a, b)) * 10) / 10;
          if (tab !== live) await tab.context().close();
          measured[key] = pct;
          if (MEASURE_ONLY) return;
          expect(pct, `${p.url} differs from its approved design on ${pct}% of the page`).toBeLessThanOrEqual(LIMITS[key] ?? MAX_DIFF_PCT);
        });
      }

      test.afterAll(() => {
        if (process.env.DESIGN_PARITY_RECORD || MEASURE_ONLY)
          writeFileSync(path.join(OUT, `measured-${role.toLowerCase()}-${size.name}.json`), `${JSON.stringify(measured, null, 2)}\n`);
      });
    });
