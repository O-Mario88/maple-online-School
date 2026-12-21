/**
 * Journal Entries end to end on the real build: the school's headteacher sees the term's journal as the design shows
 * it (the tabs' counts with the change since last term, the latest entry open with its lines), downloads an entry as
 * a PDF, saves the receipt kept with it and opens its account in the chart. The bursar, whom Maple's finance policy lets
 * change the books, drafts an entry, edits it, posts it and reverses it with a reason, then imports a spreadsheet of
 * entries as drafts and exports the term's entries. On a phone the page opens on the same term.
 * Afterwards the test removes the entries it made and their ledger postings, so the design database still matches the
 * design.
 */
import { readFileSync } from 'node:fs';

import { expect, type Page, test } from '@playwright/test';

import { DESKTOP, PHONE, type Role, settle, signIn } from './kit';
import { sql } from './records';

const MARK = 'E2E';
const school = () => `(SELECT id FROM institutions_institution WHERE name = 'Kampala Hill School')`;
const mine = `school_id = ${school()} AND description LIKE '%${MARK} %'`;
const entry = (description: string, column: string) => sql(`SELECT ${column} FROM fin_manual_entries WHERE school_id = ${school()} AND description = '${description}'`).trim();

function cleanUp(): void {
  sql(`SET LOCAL maple.ledger_purge = 'on';
    DELETE FROM fin_manual_lines WHERE entry_id IN (SELECT id FROM fin_manual_entries WHERE ${mine});
    UPDATE fin_manual_entries SET reverses_id = NULL WHERE ${mine};
    DELETE FROM fin_entries WHERE journal_id IN (SELECT journal_id FROM fin_manual_entries WHERE ${mine});
    WITH gone AS (DELETE FROM fin_manual_entries WHERE ${mine} RETURNING journal_id) DELETE FROM fin_journals WHERE id IN (SELECT journal_id FROM gone);`);
}

async function open(page: Page, role: Role = 'INSTITUTION'): Promise<void> {
  await signIn(page, role);
  await page.goto('/admin/finance/journal-entries');
  await settle(page);
}

test.describe('Journal Entries on the API', () => {
  test.beforeAll(() => {
    expect(sql(`SELECT count(*) FROM school_brought_forward WHERE page = 'journals'`).trim(), 'Seed the design database first (npm run db:design)').not.toBe('0');
    cleanUp();
  });
  test.afterAll(cleanUp);

  test('a headteacher sees the term’s journal as the design shows it, downloads an entry and opens its account', async ({ browser }) => {
    const context = await browser.newContext({ ...DESKTOP, acceptDownloads: true });
    const page = await context.newPage();
    await open(page);

    await expect(page.getByText('486', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('12%')).toBeVisible();
    await expect(page.getByText('JE-1032').first()).toBeVisible();
    await expect(page.getByText('Payment received from Green Valley Academy - Term 1 fees.')).toBeVisible();
    await expect(page.getByText('Mary N. posted JE-1032')).toBeVisible();

    const download = page.waitForEvent('download');
    await page.getByText('Download PDF', { exact: true }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe('JE-1032.pdf');
    expect(readFileSync(await file.path(), 'latin1')).toMatch(/^%PDF-1\.4[\s\S]*Journal Entry JE-1032[\s\S]*1001 - Cash at Bank/);

    await page.getByRole('tab', { name: 'Attachments (1)' }).click();
    const receipt = page.waitForEvent('download');
    await page.getByLabel('Open Receipt_RCT-20261026-118.pdf', { exact: true }).click();
    const kept = await receipt;
    expect(kept.suggestedFilename()).toBe('Receipt_RCT-20261026-118.pdf');
    expect(readFileSync(await kept.path(), 'latin1')).toMatch(/^%PDF-1\.4[\s\S]*Receipt RCT-20261026-118[\s\S]*JE-1032/);

    await page.getByText('View in General Ledger', { exact: true }).click();
    await page.waitForURL(/chart-of-accounts\?account=1001/);
    await settle(page);
    await expect(page.getByText('Accounts (Assets)')).toBeVisible();
    await expect(page.getByText('Stanbic Bank main operating account')).toBeVisible();
    await context.close();
  });

  test('the bursar drafts an entry, edits it, posts it and reverses it with a reason', async ({ browser }) => {
    const context = await browser.newContext(DESKTOP);
    const page = await context.newPage();
    await open(page, 'ACCOUNTANT');
    const draft = `${MARK} Exam Paper`;
    const edited = `${MARK} Exam Papers`;

    await page.getByText('New Journal Entry', { exact: true }).first().click();
    await page.getByLabel('Description', { exact: true }).fill(draft);
    await page.getByLabel('Line 1 account').fill('5301');
    await page.getByLabel('Line 1 debit').fill('120000');
    await page.getByLabel('Line 2 account').fill('1001');
    await page.getByLabel('Line 2 credit').fill('120000');
    await page.getByText('Save Draft', { exact: true }).click();
    await expect(page.getByText(/^JE-\d+ saved as a draft\.$/)).toBeVisible();
    expect(entry(draft, 'status')).toBe('draft');
    const number = `JE-${entry(draft, 'number')}`;
    await expect(page.getByText(number).first()).toBeVisible();

    await page.getByText('Edit Entry', { exact: true }).click();
    await page.getByLabel('Description', { exact: true }).fill(edited);
    await page.getByText('Save Draft', { exact: true }).click();
    await expect(page.getByText(`${number} saved as a draft.`)).toBeVisible();
    expect(entry(edited, 'status')).toBe('draft');

    await page.getByText('Post Entry', { exact: true }).click();
    await expect(page.getByText(`${number} posted. Debits and credits are equal.`)).toBeVisible();
    expect(entry(edited, 'status')).toBe('posted');
    expect(sql(`SELECT count(*) FROM fin_journals WHERE school_id = ${school()} AND reference = '${number}'`).trim()).toBe('1');

    await page.getByText('Reverse Entry', { exact: true }).last().click();
    await page.getByLabel('Reason', { exact: true }).fill('Printed twice by mistake');
    await page.getByText('Reverse Entry', { exact: true }).last().click();
    await expect(page.getByText(new RegExp(`^JE-\\d+ reverses ${number}\\.$`))).toBeVisible();
    expect(entry(`Reversal of ${number}: ${edited}`, 'notes')).toBe('Printed twice by mistake');
    await expect(page.getByText(`reversed ${number} with`, { exact: false })).toBeVisible();
    await context.close();
  });

  test('the bursar imports a spreadsheet of entries as drafts and exports the term’s entries', async ({ browser }) => {
    const context = await browser.newContext({ ...DESKTOP, acceptDownloads: true });
    const page = await context.newPage();
    await open(page, 'ACCOUNTANT');
    const today = new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);

    const chooser = page.waitForEvent('filechooser');
    await page.getByText('Import', { exact: true }).click();
    await (await chooser).setFiles({
      name: 'entries.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(`Reference,Date,Description,Account,Debit,Credit\nW1,${today},${MARK} Water Bill,5206,"50,000",\nW1,${today},${MARK} Water Bill,1001,,50000\n`),
    });
    await expect(page.getByText('1 entries imported from entries.csv as drafts. Post each once it balances.')).toBeVisible();
    expect(entry(`${MARK} Water Bill`, 'status')).toBe('draft');

    const download = page.waitForEvent('download');
    await page.getByText('Export', { exact: true }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/^journal-entries-term-3-\d{4}-\d{2}-\d{2}\.csv$/);
    const csv = readFileSync(await file.path(), 'utf8').split('\n');
    expect(csv[0]).toBe('Reference,Date,Description,Account,Account Name,Debit (UGX),Credit (UGX),Status');
    expect(csv.some((l) => l.includes(`${MARK} Water Bill,5206,Security,50000,0,Draft`))).toBe(true);
    await context.close();
  });

  test('on a phone the page opens on the same term', async ({ browser }) => {
    const context = await browser.newContext(PHONE);
    const page = await context.newPage();
    await open(page);
    await expect(page.getByText('Entries Summary')).toBeVisible();
    await expect(page.getByText('Term 3, 2026')).toBeVisible();
    await expect(page.getByText('JE-1032').first()).toBeVisible();
    await context.close();
  });
});
