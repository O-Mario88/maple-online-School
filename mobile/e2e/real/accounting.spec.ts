/**
 * The Accounting overview end to end on the real build: the school's headteacher sees the term's figures from the
 * ledger as the design shows them (income, expenses, the budget used, the total assets and the vendor bills) and is
 * told why they can't approve a bill, which Maple's finance policy leaves to the school's finance staff. The bursar
 * approves a pending bill, which posts it to Accounts Payable, then pays it, which clears it from the bank; reconciles
 * the bank statement, which still finds the deposit the books don't have; and downloads the Balance Sheet. On a phone
 * the headteacher sees the same term and opens the Journal Entries from its tile. Afterwards the test puts the bill back as it was, so the design
 * database still matches the design.
 */
import { readFileSync } from 'node:fs';

import { expect, type Page, test } from '@playwright/test';

import { DESKTOP, PHONE, type Role, settle, signIn } from './kit';
import { sql } from './records';

const school = () => `(SELECT id FROM institutions_institution WHERE name = 'Kampala Hill School')`;
const BILL = `school_id = ${school()} AND number = 13`;
const REFUSED = 'Only the Bursar posts to the ledger.';
const bill = (column: string) => sql(`SELECT ${column} FROM fin_bills WHERE ${BILL}`).trim();

/** B-0013 back to pending, its payments and postings taken off the ledger. */
function cleanUp(): void {
  sql(`SET LOCAL maple.ledger_purge = 'on';
    CREATE TEMP TABLE gone ON COMMIT DROP AS SELECT unnest(ARRAY[approve_journal_id, pay_journal_id]) AS id FROM fin_bills WHERE ${BILL};
    INSERT INTO gone SELECT journal_id FROM fin_bill_payments WHERE bill_id = (SELECT id FROM fin_bills WHERE ${BILL});
    DELETE FROM fin_bill_payments WHERE bill_id = (SELECT id FROM fin_bills WHERE ${BILL});
    UPDATE fin_bills SET status = 'pending', approved_by = NULL, approved_at = NULL, approve_journal_id = NULL, paid_by = NULL, paid_at = NULL, pay_journal_id = NULL, paid_minor = 0 WHERE ${BILL};
    DELETE FROM fin_entries WHERE journal_id IN (SELECT id FROM gone);
    DELETE FROM fin_journals WHERE id IN (SELECT id FROM gone);`);
}

async function open(page: Page, role: Role = 'INSTITUTION'): Promise<void> {
  await signIn(page, role);
  await page.goto('/admin/finance/accounting');
  await settle(page);
}

test.describe('the Accounting overview on the API', () => {
  test.beforeAll(() => {
    expect(sql(`SELECT count(*) FROM fin_bills WHERE school_id = ${school()}`).trim(), 'Seed the design database first (npm run db:design)').not.toBe('0');
    cleanUp();
  });
  test.afterAll(cleanUp);

  test('a headteacher sees the term’s books as the design shows them', async ({ browser }) => {
    const context = await browser.newContext(DESKTOP);
    const page = await context.newPage();
    await open(page);
    await expect(page.getByText('UGX 185,600,000')).toBeVisible();
    await expect(page.getByText('Budget Utilization')).toBeVisible();
    await expect(page.getByText('92%', { exact: true })).toBeVisible();
    await expect(page.getByText(/^UGX \d+\.\dM$/).first()).toBeVisible();
    await expect(page.getByText('ABC Stationery')).toBeVisible();
    await expect(page.getByText('Stanbic Bank – Main Account').first()).toBeVisible();
    await expect(page.getByText('UGX 300,000')).toBeVisible();
    await page.getByLabel('ABC Stationery: Pending. Tap to move it on').click();
    await expect(page.getByText(REFUSED)).toBeVisible();
    expect(bill('status')).toBe('pending');
    await context.close();
  });

  test('the bursar approves a bill, pays it, reconciles the bank and downloads the Balance Sheet', async ({ browser }) => {
    const context = await browser.newContext({ ...DESKTOP, acceptDownloads: true });
    const page = await context.newPage();
    await open(page, 'ACCOUNTANT');

    await page.getByLabel('ABC Stationery: Pending. Tap to move it on').click();
    await expect(page.getByText('ABC Stationery bill approved: UGX 2,500,000 posted to Office Stationery and Accounts Payable.')).toBeVisible();
    expect(bill('status')).toBe('approved');
    expect(sql(`SELECT a.code || ':' || e.debit_minor || ':' || e.credit_minor FROM fin_entries e JOIN fin_accounts a ON a.id = e.account_id
      WHERE e.journal_id = (SELECT approve_journal_id FROM fin_bills WHERE ${BILL}) ORDER BY a.code`).trim().split('\n')).toEqual(['2001:0:2500000', '5301:2500000:0']);

    await page.getByLabel('ABC Stationery: Approved. Tap to move it on').click();
    await expect(page.getByText('ABC Stationery paid: UGX 2,500,000 cleared from Accounts Payable.')).toBeVisible();
    expect(bill('status')).toBe('paid');
    await expect(page.getByLabel('ABC Stationery: Paid. Tap to move it on')).toBeVisible();

    await page.getByText('Reconcile Transactions', { exact: true }).click();
    await expect(page.getByText(/UGX 300,000 on 1 line isn't in the books yet; record it, then reconcile again\.$/)).toBeVisible();

    const download = page.waitForEvent('download');
    await page.getByLabel('Balance Sheet', { exact: true }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe('balance-sheet-term-3-2026.pdf');
    expect(readFileSync(await file.path(), 'latin1')).toMatch(/^%PDF-1\.4[\s\S]*Balance Sheet[\s\S]*Total assets/);
    await context.close();
  });

  test('on a phone the page opens on the same term and its tile opens the journal', async ({ browser }) => {
    const context = await browser.newContext(PHONE);
    const page = await context.newPage();
    await open(page);
    await expect(page.getByText('Term 3, 2026')).toBeVisible();
    await expect(page.getByText('UGX 185.6M')).toBeVisible();
    await expect(page.getByText('Recent Transactions')).toBeVisible();
    await page.getByLabel('Journal Entries', { exact: true }).click();
    await page.waitForURL(/journal-entries/);
    await context.close();
  });
});
