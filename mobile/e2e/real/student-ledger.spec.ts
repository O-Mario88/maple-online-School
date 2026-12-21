/**
 * Student Ledger end to end on the real build: the school's headteacher sees Daniel Okello's term as the design shows
 * it (his totals, the fee breakdown and every posting) and exports the ledger as a CSV and a QuickBooks journal; the
 * bursar waives part of his invoice with a reason, records an MTN Mobile Money payment with its reference, and on a phone makes a
 * payment link for the family. Afterwards the test removes what it posted, so the design database still matches the
 * design.
 */
import { readFileSync } from 'node:fs';

import { expect, type Page, test } from '@playwright/test';

import { DESKTOP, PHONE, settle, signIn } from './kit';
import { sql } from './records';

const MARK = 'E2E';
const REF = 'E2EMTN0001';
const daniel = `(SELECT id FROM accounts_user WHERE email = 'daniel.okello.p4a@design.maple.test')`;

function cleanUp(): void {
  sql(`BEGIN;
    SET LOCAL maple.ledger_purge = 'on';
    CREATE TEMP TABLE e2e_adj ON COMMIT DROP AS SELECT id, journal_id FROM fin_fee_adjustments WHERE student_id = ${daniel} AND reason LIKE '${MARK} %';
    CREATE TEMP TABLE e2e_pay ON COMMIT DROP AS SELECT id, journal_id, receipt_number, idempotency_key FROM fin_payments WHERE payer_reference = '${REF}';
    DELETE FROM fin_fee_adjustments WHERE id IN (SELECT id FROM e2e_adj);
    DELETE FROM inbox_notifications WHERE kind = 'payment' AND title IN (SELECT 'Payment received · ' || receipt_number FROM e2e_pay);
    DELETE FROM idempotent_requests WHERE key IN (SELECT idempotency_key FROM e2e_pay);
    DELETE FROM fin_payments WHERE id IN (SELECT id FROM e2e_pay);
    DELETE FROM fin_entries WHERE journal_id IN (SELECT journal_id FROM e2e_adj UNION SELECT journal_id FROM e2e_pay);
    DELETE FROM fin_journals WHERE id IN (SELECT journal_id FROM e2e_adj UNION SELECT journal_id FROM e2e_pay);
    DELETE FROM fin_pay_links WHERE invoice_id IN (SELECT id FROM fin_invoices WHERE student_id = ${daniel});
    UPDATE fin_invoices SET status = 'partially_paid' WHERE student_id = ${daniel} AND status NOT IN ('void', 'partially_paid');
    COMMIT;`);
}

/** The head teacher reads the ledger; only the bursar writes to it. */
async function open(page: Page, as: 'INSTITUTION' | 'ACCOUNTANT' = 'INSTITUTION'): Promise<void> {
  await signIn(page, as);
  await page.goto('/admin/finance/ledger');
  await settle(page);
}

test.describe('Student Ledger on the API', () => {
  test.describe.configure({ mode: 'serial' });
  test.beforeAll(() => {
    expect(sql(`SELECT count(*) FROM fin_fee_adjustments WHERE student_id = ${daniel} AND reason = 'Partial Scholarship'`).trim(), 'Seed the design database first (npm run db:design)').not.toBe('0');
    cleanUp();
  });
  test.afterAll(cleanUp);

  test('a headteacher sees Daniel Okello’s term and exports it', async ({ browser }) => {
    const context = await browser.newContext({ ...DESKTOP, acceptDownloads: true });
    const page = await context.newPage();
    await open(page);

    await expect(page.getByText('Daniel Okello').first()).toBeVisible();
    await expect(page.getByText('UGX 970,000')).toBeVisible();
    await expect(page.getByText('UGX 130,000')).toBeVisible();
    await expect(page.getByText('81%')).toBeVisible();
    await expect(page.getByText('Fee Breakdown (Term 3 2026)')).toBeVisible();
    await expect(page.getByText('MTN123456').first()).toBeVisible();
    await expect(page.getByText('Partial Scholarship').first()).toBeVisible();

    const csv = page.waitForEvent('download');
    await page.getByText('Export CSV', { exact: true }).click();
    const file = await csv;
    expect(file.suggestedFilename()).toBe('daniel-okello-ledger-term-3-2026.csv');
    expect(readFileSync(await file.path(), 'utf8')).toMatch(/MTN123456[\s\S]*AIRTEL34567/);

    const qb = page.waitForEvent('download');
    await page.getByText('Export to QuickBooks', { exact: true }).click();
    const journal = await qb;
    expect(journal.suggestedFilename()).toBe('daniel-okello-ledger-term-3-2026-quickbooks.csv');
    expect(readFileSync(await journal.path(), 'utf8')).toMatch(/ADJ-000001/);
    await context.close();
  });

  test('the bursar waives part of the invoice with a reason', async ({ browser }) => {
    const context = await browser.newContext(DESKTOP);
    const page = await context.newPage();
    await open(page, 'ACCOUNTANT');

    await page.getByText('Adjust / Reverse', { exact: true }).first().click();
    await page.getByLabel('Amount in UGX').fill('10000');
    await page.getByLabel('Reason').fill(`${MARK} sibling discount`);
    await page.getByText('Post Adjustment', { exact: true }).click();
    await expect(page.getByText(/Adjustment ADJ-\d+ posted: UGX 10,000 waived/)).toBeVisible();
    await expect(page.getByText('UGX 120,000')).toBeVisible();
    await expect(page.getByText(`${MARK} sibling discount`).first()).toBeVisible();
    expect(sql(`SELECT count(*) FROM fin_fee_adjustments WHERE student_id = ${daniel} AND reason = '${MARK} sibling discount'`).trim()).toBe('1');
    await context.close();
  });

  test('the bursar records an MTN Mobile Money payment with its reference', async ({ browser }) => {
    const context = await browser.newContext(DESKTOP);
    const page = await context.newPage();
    await open(page, 'ACCOUNTANT');

    await page.getByText('Add Transaction', { exact: true }).click();
    await page.getByRole('button', { name: 'MTN Mobile Money', exact: true }).click();
    await page.getByLabel('Transaction reference').fill(REF);
    await page.getByLabel('Amount (UGX)').fill('5000');
    await page.getByText('Record payment', { exact: true }).click();
    await expect(page.getByText(REF).first()).toBeVisible();
    expect(sql(`SELECT method || ':' || amount_minor FROM fin_payments WHERE payer_reference = '${REF}'`).trim()).toBe('mtn_momo:5000');
    await context.close();
  });

  test('on a phone the page opens on the same learner and makes a payment link', async ({ browser }) => {
    const context = await browser.newContext(PHONE);
    const page = await context.newPage();
    await open(page, 'ACCOUNTANT');

    await expect(page.getByText('Daniel Okello').first()).toBeVisible();
    await page.getByText('Make Payment', { exact: true }).click();
    await expect(page.getByText(/A payment link for UGX [\d,]+ is ready to send to the family/)).toBeVisible();
    expect(sql(`SELECT count(*) FROM fin_pay_links WHERE invoice_id IN (SELECT id FROM fin_invoices WHERE student_id = ${daniel})`).trim()).not.toBe('0');
    await context.close();
  });
});
