/**
 * Gate G5 (money integrity), client half: a double-click on a money form must send exactly one request.
 * Port of the Principal's re-tests for PV-001 (school "Record payment") and PC-001 (parent "Send
 * payment prompt"). Each request is held, then aborted, so nothing is written to the database: the
 * test counts how many requests one double-click sends, and how many different idempotency keys they
 * carry. Before T-01 both forms sent two requests with two keys; the submit-once primitive
 * (lib/api/use-submit.ts) brought both to one request with one key.
 */
import { type Page, type Route, test } from '@playwright/test';

import { DESKTOP, holdToLimits, settle, signIn } from './kit';

const HOLD_MS = 1_500;

/** Holds every POST to the path, then aborts it, counting requests and keys. */
async function holdPosts(page: Page, glob: string): Promise<{ requests: number; keys: Set<string> }> {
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

test('school "Record payment" double-click', async ({ browser }) => {
  const context = await browser.newContext(DESKTOP);
  const page = await context.newPage();
  await signIn(page, 'INSTITUTION');
  await page.goto('/admin/finance/fees');
  await settle(page);
  await page.getByRole('button', { name: 'Record Manual Payment' }).click();
  await page.getByRole('textbox', { name: 'Learner or invoice number' }).fill('INV-000015');
  await page.getByRole('button', { name: /owed$/ }).first().click();
  await page.getByRole('textbox', { name: 'Amount (UGX)' }).fill('100');
  const seen = await holdPosts(page, '**/api/v1/finance/payments/');
  await page.getByRole('button', { name: /^Record payment$/ }).dblclick();
  await page.waitForTimeout(HOLD_MS + 1_000);
  await context.close();
  holdToLimits('money.schoolRecordPayment', { requests: seen.requests, keys: seen.keys.size });
});

test('parent "Send payment prompt" double-click', async ({ browser }) => {
  const context = await browser.newContext(DESKTOP);
  const page = await context.newPage();
  await signIn(page, 'PARENT');
  await page.goto('/fees');
  await settle(page);
  await page.getByRole('button', { name: 'Pay INV-000004' }).click();
  await page.getByRole('textbox', { name: /^Amount/ }).fill('1,000');
  await page.getByRole('textbox', { name: 'Mobile money number' }).fill('+256700000000');
  const seen = await holdPosts(page, '**/finance/payments/checkout/');
  await page.getByRole('button', { name: 'Send payment prompt' }).dblclick();
  await page.waitForTimeout(HOLD_MS + 1_000);
  await context.close();
  holdToLimits('money.parentCheckout', { requests: seen.requests, keys: seen.keys.size });
});
