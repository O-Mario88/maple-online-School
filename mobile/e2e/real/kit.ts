/**
 * Shared helpers for the real-build tests (e2e/real): the deployment build, with no sample data, on the
 * design API and its seeded database. They are the platform audit's scripts
 * (docs/audits/maple-platform-quality) turned into tests, so the audit's measurements run on every
 * branch.
 *
 * Each spec measures counts (placeholders reached, crashes, double submits, flashes, blank hops, axe
 * violations, layout failures) and compares them with e2e/real/limits.json:
 * - a count above its limit fails (a regression);
 * - a count below its limit also fails, asking for the limit to be lowered, so limits only go down
 *   and a fix can't be undone later without the test noticing.
 * Timing-based counts (marked `noisy`) fail only when they rise.
 */
import { expect, type Page } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** ACCOUNTANT is the design school's Bursar, the one person Maple's finance policy lets record and refund its money. */
export type Role = 'STUDENT' | 'TEACHER' | 'PARENT' | 'INSTITUTION' | 'ACCOUNTANT' | 'ADMIN' | 'NONE';

export const API = process.env.REAL_API_URL ?? 'http://localhost:8088';
const ROOT = join(__dirname, '..', '..', '..');
/** Where the measurements are kept; REAL_OUT lets parts of a sweep run side by side without sharing a folder. */
export const OUT = process.env.REAL_OUT ?? join(__dirname, '..', '..', 'test-results', 'real');
const LIMITS_FILE = join(__dirname, 'limits.json');
const SIGN_IN_WAIT_MS = 61_000;
const SIGN_IN_TRIES = 4;

export const DESKTOP = { viewport: { width: 1440, height: 900 } };
export const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };

/** The design accounts' sign-ins, from the git-ignored file `npm run db:design` writes. */
function accounts(): Record<string, string> {
  const text = readFileSync(process.env.DESIGN_ACCOUNTS_FILE ?? join(ROOT, '.local', 'design-accounts.env'), 'utf8');
  return Object.fromEntries(
    text
      .split('\n')
      .map((line) => /^([A-Z_]+)=(.*)$/.exec(line.trim()))
      .filter((m): m is RegExpExecArray => m !== null)
      .map((m) => [m[1], m[2].replace(/^['"]|['"]$/g, '')]),
  );
}

/** A fresh refresh token for a design account (refresh tokens are single use). */
async function refreshToken(role: Exclude<Role, 'NONE'>): Promise<string> {
  return (await tokens(role)).refresh;
}

/** An access token for a design account, for tests that check what the API saved. */
export async function accessToken(role: Exclude<Role, 'NONE'>): Promise<string> {
  return (await tokens(role)).access;
}

/** Signs a design account in. The API allows 10 sign-ins a minute per address, so a 429 waits for the next minute. */
async function tokens(role: Exclude<Role, 'NONE'>): Promise<{ access: string; refresh: string }> {
  const a = accounts();
  const password = process.env.DESIGN_PASSWORD ?? a.DESIGN_PASSWORD;
  if (!password) throw new Error('No password for the design accounts. The accounts file leaves it out when the seed was given one: set DESIGN_PASSWORD to it.');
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
    return (await res.json()) as { access: string; refresh: string };
  }
}

/** Waits until the page shows content, nothing says it is loading, and the network is quiet (capped). */
export async function settle(page: Page, capMs = 25_000): Promise<void> {
  const start = Date.now();
  let last = -1;
  let stable = 0;
  while (Date.now() - start < capMs) {
    const s = await page
      .evaluate(() => {
        const text = document.body ? document.body.innerText : '';
        const busy = [...document.querySelectorAll('[role=progressbar], [aria-busy=true]')].filter((e) => e.getBoundingClientRect().width > 0).length;
        return { n: text.length, busy: busy + (/(^|\n)(Bundling|Loading)[^\n]{0,60}(\n|$)/.test(text) ? 1 : 0) };
      })
      .catch(() => ({ n: 0, busy: 1 }));
    if (s.n >= 40 && s.busy === 0 && s.n === last) {
      stable += 1;
      if (stable >= 2) break;
    } else stable = 0;
    last = s.n;
    await page.waitForTimeout(250);
  }
  await page.waitForLoadState('networkidle', { timeout: Math.max(1_000, capMs - (Date.now() - start)) }).catch(() => {});
}

/**
 * Signs the page in as a design account: lets the signed-out app start on /sign-in first (or it can
 * clear the session as it boots), then stores the refresh token. NONE stays signed out.
 */
export async function signIn(page: Page, role: Role): Promise<void> {
  await page.goto('/sign-in');
  await settle(page, 15_000);
  if (role === 'NONE') return;
  const token = await refreshToken(role);
  await page.evaluate((t) => sessionStorage.setItem('maple.refresh', t), token);
}

export interface PageState {
  comingSoon: boolean;
  crash: boolean;
  notFound: boolean;
  roleNotice: boolean;
  errorMessage: boolean;
}

/** What the page shows, by the audit crawl's rules (docs/audits/.../specialist/04a-route-crawl.md §2). */
export function inspect(page: Page): Promise<PageState> {
  return page.evaluate(() => {
    const body = document.body.innerText;
    const alerts = [...document.querySelectorAll('[role=alert]')].map((a) => (a as HTMLElement).innerText);
    return {
      comingSoon: /Coming soon/.test(body) && /This part of Maple is on its way/.test(body),
      crash: alerts.some((a) => /Try again/.test(a) && /Go to Home/.test(a)) || /This page couldn.t load/.test(body),
      notFound: /Page not found|Unmatched Route|This screen doesn.t exist|can.t be found/i.test(body),
      roleNotice: /isn.t part of your account/i.test(body),
      errorMessage: /\b(could not load|couldn.t load|something went wrong)\b/i.test(body),
    };
  });
}

export interface Layout {
  overflow: boolean;
  collapsedText: number;
}

/**
 * Layout failures by the audit's rules (specialist/07-accessibility-responsive.md): the page scrolls
 * sideways, or a text block has collapsed to one letter per line (narrower than 30 px, taller than
 * 150 px, as /curriculums did on a fresh phone load, AX-001).
 */
export function layout(page: Page): Promise<Layout> {
  return page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    collapsedText: [...document.querySelectorAll('div[dir=auto]')].filter((e) => {
      const r = e.getBoundingClientRect();
      return (e.textContent ?? '').trim().length > 8 && r.width > 0 && r.width < 30 && r.height > 150;
    }).length,
  }));
}

/** The served pages grouped by the account that opens them, for the specs that visit each once. */
export function byRole<T extends { role: string }>(items: readonly T[]): [Role, T[]][] {
  const roles: Role[] = ['NONE', 'STUDENT', 'TEACHER', 'PARENT', 'INSTITUTION', 'ADMIN'];
  const all = roles.map((role) => [role, items.filter((i) => i.role === role)] as [Role, T[]]);
  return onlyPart(all).filter(([, list]) => list.length > 0);
}

/**
 * REAL_PART narrows a sweep to some accounts' pages ("ADMIN,NONE"), optionally a slice of them ("INSTITUTION:0-12"), so
 * a long sweep can be run in parts and resumed. Unset, every page is visited, as the gated runs do.
 */
function onlyPart<T>(groups: [Role, T[]][]): [Role, T[]][] {
  const part = process.env.REAL_PART;
  if (!part) return groups;
  const [accounts, range] = part.split(':');
  const [from, to] = (range ?? '').split('-').map(Number);
  return groups
    .filter(([r]) => accounts.split(',').includes(r))
    .map(([r, list]) => [r, range ? list.slice(from, to) : list] as [Role, T[]]);
}

/**
 * Keeps which page (or control) each count came from, beside the totals
 * (test-results/real/<name>.pages.json), so a count that moves between runs can be traced to its page.
 */
export function keepWhere(name: string, where: Record<string, unknown>): void {
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, `${name}.pages.json`), `${JSON.stringify(where, null, 2)}\n`);
}

/** The names of the states a page shows, e.g. ["crash", "errorMessage"]. */
export function shown(state: PageState): string[] {
  return Object.entries(state).flatMap(([key, on]) => (on ? [key] : []));
}

type Limits = Record<string, number>;

/**
 * Records measured counts and holds them to their limits. A count with no limit yet fails, so every
 * new measurement gets a deliberate baseline in limits.json.
 */
export function holdToLimits(name: string, measured: Record<string, number>, options: { noisy?: readonly string[] } = {}): void {
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, `${name}.json`), `${JSON.stringify(measured, null, 2)}\n`);
  const limits = JSON.parse(readFileSync(LIMITS_FILE, 'utf8')) as Limits;
  const problems: string[] = [];
  for (const [key, value] of Object.entries(measured)) {
    const id = `${name}.${key}`;
    const limit = limits[id];
    if (limit === undefined) problems.push(`${id} = ${value} has no limit in e2e/real/limits.json`);
    else if (value > limit) problems.push(`${id} rose to ${value} (limit ${limit})`);
    else if (value < limit && !options.noisy?.includes(key)) problems.push(`${id} fell to ${value}: lower its limit from ${limit} to ${value}`);
  }
  expect(problems, problems.join('\n')).toEqual([]);
}
