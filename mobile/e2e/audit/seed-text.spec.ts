/**
 * Platform audit, seed reconciliation by words and figures (docs/audits/platform-2026-12-22).
 *
 * For every approved design page in e2e/design-pages.json it reads the words and figures the design build shows on
 * its sample data, then the words and figures the real build shows on the seeded design database, signed in as the
 * same design account, and lists each sample figure, name and heading the real page doesn't show. A figure the design
 * shows that the real page lacks is a gap in the seeder, in the API or in the page's wiring; the audit says which.
 * Dates, clock times and "ago" ages are left out: the seeder moves sample dates to near today on purpose.
 *
 * It changes nothing and asserts nothing about the counts: it writes test-results/audit/seed-text.json for the
 * report. It skips unless AUDIT_LIVE_URL is set:
 *   AUDIT_LIVE_URL=http://localhost:8196 AUDIT_API_URL=http://localhost:8199 AUDIT_SAMPLE_URL=http://localhost:8195 \
 *   DESIGN_ACCOUNTS_FILE=… npx playwright test e2e/audit/seed-text.spec.ts --workers=1
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { expect, type Page, test } from '@playwright/test';

const LIVE = process.env.AUDIT_LIVE_URL;
const SAMPLE = process.env.AUDIT_SAMPLE_URL ?? 'http://localhost:8195';
const API = process.env.AUDIT_API_URL ?? 'http://localhost:8199';
// AUDIT_OUT keeps the texts outside test-results, which other Playwright runs empty.
const OUT = process.env.AUDIT_OUT ?? path.join(__dirname, '..', '..', 'test-results', 'audit');
const TEXTS = path.join(OUT, 'texts');
const ACCOUNTS = process.env.DESIGN_ACCOUNTS_FILE ?? path.join(__dirname, '..', '..', '..', '.local', 'design-accounts.env');

type Role = 'STUDENT' | 'LEARNER_P7' | 'TEACHER' | 'PARENT' | 'INSTITUTION' | 'ONBOARDING' | 'ADMIN' | 'NONE';
type DesignPage = { route: string; url: string; role: Role; live?: string; clock?: string; sampleClock?: string };

const ALL_PAGES: readonly DesignPage[] = JSON.parse(readFileSync(path.join(__dirname, '..', 'design-pages.json'), 'utf8'));
/** Real addresses of sample records whose id the seeded database gives differently (the seeder keeps them stable). */
const LIVE_URLS: Record<string, string> = JSON.parse(readFileSync(path.join(__dirname, 'live-urls.json'), 'utf8'));
/** AUDIT_ONLY="url,url" compares just those pages, to repeat a few after a fix. */
const ONLY = (process.env.AUDIT_ONLY ?? '').split(',').filter(Boolean);
const PAGES = ONLY.length ? ALL_PAGES.filter((p) => ONLY.includes(p.url)) : ALL_PAGES;
const AS: Record<Role, string | null> = {
  STUDENT: 'learner',
  LEARNER_P7: 'learner',
  TEACHER: 'teacher',
  PARENT: 'parent',
  INSTITUTION: 'school',
  ONBOARDING: 'school',
  ADMIN: 'command',
  NONE: null,
};
const VIEWPORT = { width: 1536, height: 1024 };
const SIGN_IN_WAIT_MS = 61_000;

const MONTH = '(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\\.?';
const WEEKDAY = '(?:Mon|Tue|Tues|Wed|Thu|Thur|Thurs|Fri|Sat|Sun)[a-z]*';
/** Text the seeder moves on purpose: dates, clock times, weekdays and ages. */
const MOVING = [
  new RegExp(`\\b\\d{1,2}(?:st|nd|rd|th)?\\s+${MONTH}(?:,?\\s+\\d{4})?`, 'g'),
  new RegExp(`\\b${MONTH}\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?`, 'g'),
  new RegExp(`\\b${MONTH}\\s+\\d{4}\\b`, 'g'),
  new RegExp(`\\b${WEEKDAY}\\b`, 'g'),
  /\b\d{1,2}:\d{2}(?:\s*[AaPp]\.?[Mm]\.?)?/g,
  /\b\d{1,2}\s*[AaPp][Mm]\b/g,
  /\b\d{4}-\d{2}-\d{2}\b/g,
  /\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/g,
  /\b\d+\s*(?:s|sec|secs|seconds?|m|min|mins|minutes?|h|hr|hrs|hours?|d|days?|w|wk|wks|weeks?|mo|months?|y|yrs?|years?)\s+ago\b/gi,
  /\b(?:in|for)\s+\d+\s*(?:days?|hours?|hrs?|minutes?|mins?|weeks?)\b/gi,
  /\b\d+\s*(?:days?|hours?|hrs?|minutes?|mins?)\s+(?:left|remaining|to go|overdue|late)\b/gi,
];

/** The figures and proper words a page shows, with the moving parts taken out. */
export function tokens(text: string): { figures: string[]; words: string[] } {
  const lines = text.split('\n').map((line) => MOVING.reduce((t, re) => t.replace(re, ' '), line));
  const figures = lines.flatMap((still) => [...still.matchAll(/(?:UGX|USD|KES|KSh|Shs?|\$|£|€)?\s?\d[\d,]*(?:\.\d+)?\s?(?:%|k\b|K\b|M\b|bn\b)?/g)]
    .map((m) => m[0].replace(/\s+/g, '').replace(/,/g, ''))
    .filter((f) => /\d{2,}|%|[A-Za-z$£€]/.test(f)));
  // Words are read line by line, so a heading and the line under it never join into one name.
  const words = lines.flatMap((still) => [...still.matchAll(/\b[A-Z][a-z’'-]+(?:[ \t]+(?:of|and|&|the|for|in)?[ \t]*[A-Z][a-z’'-]+){1,3}\b/g)].map((m) => m[0].replace(/\s+/g, ' ')));
  return { figures: [...new Set(figures)], words: [...new Set(words)] };
}

function accounts(): Record<string, string> {
  return Object.fromEntries(
    readFileSync(ACCOUNTS, 'utf8')
      .split('\n')
      .map((line) => /^([A-Z0-9_]+)=(.*)$/.exec(line.trim()))
      .filter((m): m is RegExpExecArray => m !== null)
      .map((m) => [m[1], m[2].replace(/^['"]|['"]$/g, '')]),
  );
}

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
    if (res.status === 429 && attempt < 3) {
      await new Promise((r) => setTimeout(r, SIGN_IN_WAIT_MS));
      continue;
    }
    if (!res.ok) throw new Error(`The API refused ${role}'s sign-in (${res.status}).`);
    return ((await res.json()) as { refresh: string }).refresh;
  }
}

async function settle(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() => document.body.innerText.length), { timeout: 120_000 }).toBeGreaterThan(150);
  await page.waitForLoadState('networkidle');
  await expect(page.getByText(/^(Bundling|Loading)/).filter({ visible: true })).toHaveCount(0);
  // Queries that start after the first paint (a count beside a heading) land later: wait until the text holds still.
  let last = '';
  await expect
    .poll(async () => {
      const now = await page.evaluate(() => document.body.innerText);
      const still = now === last;
      last = now;
      return still;
    }, { timeout: 30_000, intervals: [1_500] })
    .toBe(true);
}

/** All the text a page holds, scrolled panes included (innerText of hidden-overflow panes still counts). */
const textOf = (page: Page) => page.evaluate(() => document.body.innerText);

interface Row {
  key: string;
  url: string;
  role: Role;
  figures: number;
  words: number;
  missingFigures: string[];
  missingWords: string[];
  extraFigures: string[];
  error?: string;
}
const rows: Row[] = [];

for (const role of [...new Set(PAGES.map((p) => p.role))])
  test.describe(`sample figures reach the real page: ${role.toLowerCase()}`, () => {
    test.skip(!LIVE, 'Set AUDIT_LIVE_URL to a real build on the seeded design database (see the header).');
    test.describe.configure({ mode: 'serial' });
    let sample: Page;
    let live: Page;
    const contextOptions = { viewport: VIEWPORT, deviceScaleFactor: 1, timezoneId: 'Africa/Kampala', locale: 'en-GB', reducedMotion: 'reduce' as const };
    const signedIn = async (tab: Page, refresh: string | null) => {
      if (refresh === null) return;
      await tab.goto(`${LIVE}/sign-in`);
      await settle(tab);
      await tab.evaluate((t) => sessionStorage.setItem('maple.refresh', t), refresh);
    };
    const fixedTab = async (moment: string) => {
      const browser = sample.context().browser();
      if (!browser) throw new Error('No browser to open a tab at the sample moment in.');
      const tab = await (await browser.newContext(contextOptions)).newPage();
      const day = moment.startsWith('T') ? new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10) : '';
      await tab.clock.setFixedTime(new Date(`${day}${moment}:00+03:00`));
      return tab;
    };

    test.beforeAll(async ({ browser }) => {
      const ctx = await browser.newContext(contextOptions);
      sample = await ctx.newPage();
      live = await ctx.newPage();
      await signedIn(live, role === 'NONE' ? null : await refreshToken(role));
    });

    for (const p of PAGES.filter((x) => x.role === role)) {
      const key = `${p.url} ${role}`;
      test(key, async () => {
        const slug = `${p.url.replace(/\W+/g, '-').replace(/^-|-$/g, '') || 'home'}-${role.toLowerCase()}`;
        mkdirSync(TEXTS, { recursive: true });
        const row: Row = { key, url: p.url, role, figures: 0, words: 0, missingFigures: [], missingWords: [], extraFigures: [] };
        rows.push(row);
        try {
          const as = AS[role];
          const design = p.sampleClock ? await fixedTab(p.sampleClock) : sample;
          await design.goto(`${SAMPLE}${p.url}${as ? `${p.url.includes('?') ? '&' : '?'}as=${as}` : ''}`);
          await settle(design);
          const designText = await textOf(design);
          writeFileSync(path.join(TEXTS, `${slug}-design.txt`), designText);
          const want = tokens(designText);
          if (design !== sample) await design.context().close();
          let tab = live;
          if (p.clock) {
            tab = await fixedTab(p.clock);
            await signedIn(tab, role === 'NONE' ? null : await refreshToken(role));
          }
          await tab.goto(`${LIVE}${LIVE_URLS[p.url] ?? p.live ?? p.url}`);
          await settle(tab);
          const real = await textOf(tab);
          writeFileSync(path.join(TEXTS, `${slug}-real.txt`), real);
          const got = tokens(real);
          if (tab !== live) await tab.context().close();
          const realFlat = real.replace(/\s+/g, ' ');
          const realFigures = new Set(got.figures);
          row.figures = want.figures.length;
          row.words = want.words.length;
          row.missingFigures = want.figures.filter((f) => !realFigures.has(f));
          row.missingWords = want.words.filter((w) => !realFlat.includes(w));
          const wanted = new Set(want.figures);
          row.extraFigures = got.figures.filter((f) => !wanted.has(f));
        } catch (e) {
          row.error = (e instanceof Error ? e.message : String(e)).replace(/\u001b\[[0-9;]*m/g, '').split('\n').slice(0, 3).join(' ');
        }
      });
    }

    test.afterAll(() => {
      mkdirSync(OUT, { recursive: true });
      writeFileSync(path.join(OUT, `seed-text-${role.toLowerCase()}.json`), `${JSON.stringify(rows.filter((r) => r.role === role), null, 1)}\n`);
    });
  });
