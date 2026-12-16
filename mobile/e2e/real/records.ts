/**
 * Shared pieces of the real-build tests that press write forms (double-submit.spec.ts,
 * duplicate-payment.spec.ts): hurried presses, request counting, the design API, and deleting
 * exactly the records a run made, by id.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { type BrowserContextOptions, type Locator, type Page, type Route } from '@playwright/test';

import { API, DESKTOP, PHONE } from './kit';

export const WIDTHS: readonly [string, BrowserContextOptions][] = [
  ['1440', { ...DESKTOP, hasTouch: true }],
  ['390', PHONE],
];
export type Gesture = 'double-click' | 'double tap' | 'triple tap';
export const SETTLE_MS = 2_500;
export const HOLD_MS = 1_500;

/** Presses the button as a person in a hurry would. */
export async function press(page: Page, button: Locator, gesture: Gesture): Promise<void> {
  await button.scrollIntoViewIfNeeded();
  if (gesture === 'double-click') return button.dblclick();
  const box = await button.boundingBox();
  if (!box) throw new Error('The button is not on screen.');
  const taps = gesture === 'triple tap' ? 3 : 2;
  for (let i = 0; i < taps; i++) await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
}

/** Counts the POSTs to one API path and the different Idempotency-Keys they carry. */
export function watchPosts(page: Page, path: RegExp): { requests: number; keys: Set<string> } {
  const seen = { requests: 0, keys: new Set<string>() };
  page.on('request', (r) => {
    if (r.method() !== 'POST' || !path.test(new URL(r.url()).pathname)) return;
    seen.requests += 1;
    seen.keys.add(r.headers()['idempotency-key'] ?? '');
  });
  return seen;
}

/** Keeps each press's counts next to the totals holdToLimits records, for reading a failure. */
export function keepRuns(name: string, runs: readonly object[]): void {
  const dir = join(__dirname, '..', '..', 'test-results', 'real');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${name}.runs.json`), `${JSON.stringify(runs, null, 2)}\n`);
}

export async function apiGet<T>(token: string, path: string): Promise<T> {
  const res = await fetch(`${API}${path}`, { headers: { authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`GET ${path}: ${res.status}`);
  return (await res.json()) as T;
}

export type Paged<T> = { results: T[]; next: string | null };
export async function everyPage<T>(token: string, path: string): Promise<T[]> {
  const all: T[] = [];
  for (let n = 1; ; n++) {
    const page = await apiGet<Paged<T>>(token, `${path}${path.includes('?') ? '&' : '?'}page=${n}`);
    all.push(...page.results);
    if (!page.next) return all;
  }
}

/** The design database, for deleting exactly the rows this run made (CI's DESIGN_DATABASE_URL, else the local API's). */
export function sql(statement: string): string {
  const url = process.env.DESIGN_DATABASE_URL ?? /^DATABASE_URL=(.*)$/m.exec(readFileSync(join(__dirname, '..', '..', '..', '.local', 'design-api.env'), 'utf8'))?.[1];
  if (!url) throw new Error('No design database URL to clean up with.');
  return execFileSync('psql', [url.replace(/^['"]|['"]$/g, ''), '-At', '-v', 'ON_ERROR_STOP=1', '-c', statement], { encoding: 'utf8' });
}

/** A Postgres array literal of ids, for `= ANY(...)`. */
export const idList = (ids: readonly number[]) => `'{${ids.map((id) => Math.trunc(id)).join(',')}}'::bigint[]`;

export const textbox = (page: Page, name: string | RegExp) => page.getByRole('textbox', { name }).first();

/** Of several fields with the same label, the one nearest above the button (the Fees page also has "Add fee"'s amount). */
export async function fieldAbove(fields: Locator, button: Locator): Promise<Locator> {
  const at = (await button.boundingBox())?.y ?? 0;
  const tops = await Promise.all((await fields.all()).map(async (f) => ({ f, y: (await f.boundingBox())?.y ?? Infinity })));
  const above = tops.filter((t) => t.y < at).sort((x, y) => y.y - x.y)[0];
  if (!above) throw new Error('No field above the button.');
  return above.f;
}

/** Holds every POST to the path, then aborts it, so a money form writes nothing (as money.spec.ts). */
export async function holdPosts(page: Page, glob: string): Promise<{ requests: number; keys: Set<string> }> {
  const seen = { requests: 0, keys: new Set<string>() };
  await page.route(glob, async (route: Route) => {
    if (route.request().method() !== 'POST') return route.continue();
    seen.requests += 1;
    seen.keys.add(route.request().headers()['idempotency-key'] ?? '');
    await new Promise((r) => setTimeout(r, HOLD_MS));
    return route.abort('failed');
  });
  return seen;
}

/** Opens Fees & Finance's "Record a payment" sheet: a quick action on a desktop, the phone menu on a phone. */
export async function openPaymentSheet(page: Page, width: string): Promise<void> {
  if (width === '1440') return page.getByRole('button', { name: 'Record Manual Payment' }).first().click();
  await page.getByText('Record a payment', { exact: true }).first().click();
}
