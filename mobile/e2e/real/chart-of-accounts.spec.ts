/**
 * Chart of Accounts end to end on the real build: the school's headteacher sees the school's 94 accounts as the
 * design shows them (the change since a year before, the account the fees go to with its parent and balance), picks
 * an earlier term and sees its balances at its close. Once the headteacher switches it on for the bursar, the bursar adds
 * an account, edits it, makes it inactive and deletes it, adds a sub-category, imports a spreadsheet of accounts and
 * exports the chart. On a phone the page opens on the same accounts. Afterwards the test removes what it added, so the design database still matches the design.
 */
import { readFileSync } from 'node:fs';

import { expect, type Page, test } from '@playwright/test';

import { accessToken, API, DESKTOP, PHONE, type Role, settle, signIn } from './kit';
import { sql } from './records';

const ADDED = '6990';
const IMPORTED = '6991';
const GROUP = 'New Expenses Group 1';
const school = () => `(SELECT id FROM institutions_institution WHERE name = 'Kampala Hill School')`;
const account = (code: string, column: string) => sql(`SELECT ${column} FROM fin_accounts WHERE school_id = ${school()} AND code = '${code}'`).trim();

function cleanUp(): void {
  sql(`DELETE FROM fin_account_log WHERE school_id = ${school()} AND (line LIKE '%${ADDED}%' OR line LIKE '%${IMPORTED}%' OR line LIKE 'imported %' OR line LIKE '%${GROUP}%')`);
  sql(`DELETE FROM fin_accounts WHERE school_id = ${school()} AND code IN ('${ADDED}', '${IMPORTED}')`);
  sql(`DELETE FROM fin_account_groups WHERE school_id = ${school()} AND name = '${GROUP}'`);
}

/** The headteacher's own switch on Settings. The sample school has it off for its Bursar, as the Settings design shows. */
async function bursarMayEditAccounts(on: boolean): Promise<void> {
  const id = sql(`SELECT ${school()}`).trim();
  const res = await fetch(`${API}/api/v1/schools/${id}/settings/permissions/`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${await accessToken('INSTITUTION')}` },
    body: JSON.stringify({ position: 'bursar', permission: 'finance.chart', on }),
  });
  expect(res.ok, await res.text()).toBe(true);
}

async function open(page: Page, role: Role = 'INSTITUTION'): Promise<void> {
  await signIn(page, role);
  await page.goto('/admin/finance/chart-of-accounts');
  await settle(page);
}

test.describe('Chart of Accounts on the API', () => {
  test.beforeAll(async () => {
    expect(sql(`SELECT count(*) FROM fin_accounts WHERE school_id = ${school()}`).trim(), 'Seed the design database first (npm run db:design)').toBe('94');
    cleanUp();
    await bursarMayEditAccounts(true);
  });
  test.afterAll(async () => {
    cleanUp();
    await bursarMayEditAccounts(false);
  });

  test('a headteacher sees the chart as the design shows it and its balances at an earlier term’s close', async ({ browser }) => {
    const context = await browser.newContext(DESKTOP);
    const page = await context.newPage();
    await open(page);

    await expect(page.getByText('94', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('12%')).toBeVisible();
    await expect(page.getByText('4100 - School Fees Income')).toBeVisible();
    const today = Number(account('4101', 'opening_minor'));
    expect(today).toBeGreaterThan(0);
    const balance = page.getByText(/^UGX [\d,]+$/).first();
    const now = await balance.textContent();

    // Term 3 is under way; the next choice is Term 1, which has closed: its balances stand at its close.
    const asked = page.waitForRequest((r) => r.url().includes('/books/accounts/?as_of=2026-05-01'));
    await page.getByText('Term 3', { exact: true }).click();
    await asked;
    await expect(page.getByText('Term 1', { exact: true })).toBeVisible();
    await expect(balance).not.toHaveText(now ?? '');
    await context.close();
  });

  test('the bursar adds an account, edits it, makes it inactive and deletes it, and adds a sub-category', async ({ browser }) => {
    const context = await browser.newContext(DESKTOP);
    const page = await context.newPage();
    await open(page, 'ACCOUNTANT');

    await page.getByText('Add Account', { exact: true }).first().click();
    await page.getByRole('radio', { name: 'Expense' }).click();
    await page.getByLabel('Account code').fill(ADDED);
    await page.getByLabel('Account name').fill('Exam Printing');
    await page.getByRole('textbox', { name: 'Description', exact: true }).fill('Printing the term’s examination papers');
    await page.getByText('Add Account', { exact: true }).last().click();
    await expect(page.getByText(`${ADDED} Exam Printing added under Expense`)).toBeVisible();
    expect(account(ADDED, 'name')).toBe('Exam Printing');
    await expect(page.getByText('Printing the term’s examination papers')).toBeVisible();

    await page.getByText('Edit Account', { exact: true }).click();
    await page.getByLabel('Account name').fill('Examination Printing');
    await page.getByText('Save Changes', { exact: true }).click();
    await expect(page.getByText(`${ADDED} Examination Printing saved.`)).toBeVisible();
    expect(account(ADDED, 'name')).toBe('Examination Printing');

    await page.getByRole('tab', { name: 'Settings' }).click();
    await page.getByText('Make Inactive', { exact: true }).click();
    await expect(page.getByText(`${ADDED} is inactive.`, { exact: false })).toBeVisible();
    expect(account(ADDED, 'status')).toBe('inactive');

    await page.getByRole('tab', { name: /^Activity/ }).click();
    await expect(page.getByText(/deactivated 6990/)).toBeVisible();

    await page.getByRole('tab', { name: 'Settings' }).click();
    await page.getByText('Delete Account', { exact: true }).click();
    await expect(page.getByText(`${ADDED} Examination Printing deleted.`)).toBeVisible();
    expect(account(ADDED, 'count(*)')).toBe('0');

    await page.getByText('Add Category', { exact: true }).click();
    await expect(page.getByText(`Sub-category "${GROUP}" added under Expenses.`, { exact: false })).toBeVisible();
    expect(sql(`SELECT count(*) FROM fin_account_groups WHERE school_id = ${school()} AND name = '${GROUP}'`).trim()).toBe('1');
    await context.close();
  });

  test('the bursar imports a spreadsheet of accounts and exports the chart', async ({ browser }) => {
    const context = await browser.newContext({ ...DESKTOP, acceptDownloads: true });
    const page = await context.newPage();
    await open(page, 'ACCOUNTANT');

    const chooser = page.waitForEvent('filechooser');
    await page.getByText('Import', { exact: true }).click();
    await (await chooser).setFiles({
      name: 'accounts.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(`Code,Account Name,Type,Sub-Category,Description\n${IMPORTED},Sports Day,Expense,Operational Expenses,Sports day costs\n`),
    });
    await expect(page.getByText('1 accounts imported from accounts.csv.')).toBeVisible();
    expect(account(IMPORTED, 'name')).toBe('Sports Day');

    const download = page.waitForEvent('download');
    await page.getByText('Export', { exact: true }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/^chart-of-accounts-\d{4}-\d{2}-\d{2}\.csv$/);
    const csv = readFileSync(await file.path(), 'utf8').split('\n');
    expect(csv[0]).toBe('Code,Account Name,Type,Sub-Category,Parent,Balance (UGX),Status,Description');
    expect(csv).toHaveLength(96);
    expect(csv.some((l) => l.startsWith(`${IMPORTED},Sports Day,Expense`))).toBe(true);
    await context.close();
  });

  test('on a phone the page opens on the same accounts', async ({ browser }) => {
    const context = await browser.newContext(PHONE);
    const page = await context.newPage();
    await open(page);
    await expect(page.getByText('Accounts Overview')).toBeVisible();
    await expect(page.getByText('Term 3, 2026')).toBeVisible();
    await expect(page.getByText('School Fees', { exact: true }).first()).toBeVisible();
    await context.close();
  });
});
