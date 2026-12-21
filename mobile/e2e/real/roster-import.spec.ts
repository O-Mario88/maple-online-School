/**
 * The Roster Manager end to end on the real build: the school's registrar fixes a parent email on the seeded
 * sample import, uploads a file of its own (which sets the sample aside), adds a learner by hand, imports a ready
 * row (which makes the learner the school's), and saves the parent claim cards; on a phone the page opens on the
 * upload screen, as the design does, and Import Roster shows the open import.
 *
 * Afterwards the test deletes the learners and the import it made, and puts the seeded sample import back as it
 * was, so the design database still matches the design.
 */
import { readFileSync } from 'node:fs';

import { expect, type Locator, type Page, test } from '@playwright/test';

import { DESKTOP, PHONE, settle, signIn } from './kit';
import { idList, sql } from './records';

const FILE = 'E2E Students.csv';
const CSV = [
  'First Name,Last Name,Class,Date of Birth,Gender,Parent Phone,Parent Email',
  'Ruth,Atim,P4A,2015-02-03,Female,+256 700 000 001,ruth.parent@example.com',
  'Moses,Kato,P4B,2015-05-06,Male,+256 700 000 002,',
].join('\n');

const seededImport = () => Number(sql(`SELECT id FROM roster_imports WHERE status = 'open' AND file_name = 'Primary 4 Students.csv'`).trim() || 0);
const ofFile = `SELECT id FROM roster_imports WHERE file_name = '${FILE}'`;

async function firstEmpty(fields: Locator): Promise<Locator> {
  for (const f of await fields.all()) if ((await f.inputValue()) === '') return f;
  throw new Error('No row lacks a parent email.');
}

async function open(page: Page): Promise<void> {
  await signIn(page, 'INSTITUTION');
  await page.goto('/admin/rosters');
  await settle(page);
}

test.describe('the Roster Manager on the API', () => {
  test.describe.configure({ mode: 'serial' });
  let seed = 0;

  test.beforeAll(() => {
    seed = seededImport();
    expect(seed, 'Seed the design database first (npm run db:design): it holds the sample import').toBeGreaterThan(0);
  });

  test.afterAll(() => {
    if (!seed) return;
    const learners = sql(`SELECT person_id FROM roster_import_rows WHERE person_id IS NOT NULL AND import_id IN (${ofFile})`)
      .split('\n')
      .filter(Boolean)
      .map(Number);
    if (learners.length) {
      const ids = idList(learners);
      sql(`DELETE FROM classes_classenrollment WHERE student_id = ANY(${ids})`);
      sql(`DELETE FROM institutions_institutionmembership WHERE user_id = ANY(${ids})`);
      sql(`DELETE FROM accounts_studentprofile WHERE user_id = ANY(${ids})`);
      sql(`DELETE FROM accounts_user WHERE id = ANY(${ids})`);
    }
    sql(`DELETE FROM roster_imports WHERE id IN (${ofFile})`);
    sql(`UPDATE roster_import_rows SET fixes = '{}' WHERE import_id = ${seed}`);
    sql(`UPDATE roster_imports SET status = 'open', completed_at = NULL WHERE id = ${seed}`);
  });

  test('a registrar fixes, uploads, adds, imports and prints claim cards on a desk', async ({ browser }) => {
    const context = await browser.newContext({ ...DESKTOP, acceptDownloads: true });
    const page = await context.newPage();
    await open(page);

    // The seeded sample, as the design shows it.
    await expect(page.getByText('Primary 4 Students.csv').first()).toBeVisible();
    await expect(page.getByText('Ready to Import (280)')).toBeVisible();
    await expect(page.getByText('Needs Review (32)')).toBeVisible();

    // A parent email typed in a row that lacked one makes the row ready.
    const blank = await firstEmpty(page.getByRole('textbox', { name: 'Parent email', exact: true }));
    await blank.fill('parent.fixed@example.com');
    await blank.blur();
    await expect(page.getByText('Ready to Import (281)')).toBeVisible();
    await expect(page.getByText('Needs Review (31)')).toBeVisible();

    // A file of the school's own replaces the sample.
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Change File' }).click();
    await (await chooser).setFiles({ name: FILE, mimeType: 'text/csv', buffer: Buffer.from(CSV) });
    await expect(page.getByText(FILE).first()).toBeVisible();
    await expect(page.getByText('All (2)')).toBeVisible();

    // Someone added by hand joins it.
    await page.getByRole('button', { name: 'Add Individual' }).click();
    await page.getByRole('textbox', { name: 'First Name' }).fill('Grace');
    await page.getByRole('textbox', { name: 'Last Name' }).fill('Akol');
    await page.getByRole('textbox', { name: 'Parent Email', exact: true }).fill('grace.parent@example.com');
    await page.getByRole('button', { name: 'Add student' }).click();
    await expect(page.getByText('All (3)')).toBeVisible();
    // The sheet fades out before it leaves the page; the edit below opens one of its own.
    await expect(page.getByRole('textbox', { name: 'First Name' })).toHaveCount(0);

    // Filters narrows the table to a class, and Clear shows it all again.
    await page.getByRole('button', { name: 'Filters', exact: true }).click();
    await page.getByRole('tab', { name: 'P4B', exact: true }).click();
    await page.getByRole('button', { name: 'Apply' }).click();
    await expect(page.getByRole('button', { name: 'Filters (1)' })).toBeVisible();
    await expect(page.getByText('Moses', { exact: true })).toBeVisible();
    await expect(page.getByText('Ruth', { exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Filters (1)' }).click();
    await page.getByRole('button', { name: 'Clear' }).click();
    await expect(page.getByText('Ruth', { exact: true })).toBeVisible();

    // A row's options edit its details on the API.
    await page.getByRole('button', { name: 'Options for row 2' }).click();
    await page.getByRole('button', { name: /^Edit details/ }).click();
    await page.getByRole('textbox', { name: 'Last Name' }).fill('Kato-Ssali');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Kato-Ssali', { exact: true })).toBeVisible();
    expect(sql(`SELECT fixes->>'Last Name' FROM roster_import_rows WHERE import_id IN (${ofFile}) AND n = 2`).trim()).toBe('Kato-Ssali');

    // Importing Ruth makes her the school's learner.
    await page.getByRole('checkbox').first().click();
    await page.getByRole('button', { name: 'Import Selected' }).click();
    const ruthId = () => sql(`SELECT coalesce(person_id::text, '') FROM roster_import_rows WHERE import_id IN (${ofFile}) AND n = 1`).trim();
    await expect.poll(ruthId).not.toBe('');
    const ruth = Number(ruthId());
    expect(sql(`SELECT full_name FROM accounts_user WHERE id = ${ruth}`).trim()).toBe('Ruth Atim');
    expect(sql(`SELECT count(*) FROM institutions_institutionmembership WHERE user_id = ${ruth} AND status = 'active'`).trim()).toBe('1');

    // Her parent's claim card is saved to print, with a QR code that opens the claim page with her code filled in.
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Print QR Codes' }).click();
    const cards = await download;
    expect(cards.suggestedFilename()).toBe('parent-claim-cards.html');
    expect(sql(`SELECT count(*) FROM parent_claim_codes WHERE student_id = ${ruth}`).trim()).toBe('1');
    const html = readFileSync(await cards.path(), 'utf8');
    expect(html).toContain('Ruth Atim');
    const code = /class="code">([A-Z0-9-]+)</.exec(html)?.[1] ?? '';
    expect(code).not.toBe('');
    expect(html).toMatch(/<svg [^>]*viewBox="0 0 \d+ \d+"/);
    expect(html).toContain('/claim-child');
    await page.goto(`/claim-child?code=${encodeURIComponent(code)}`);
    await expect(page.getByLabel('Claim code')).toHaveValue(code.replace(/[^A-Z0-9]/gi, '').toUpperCase());
    await context.close();
  });

  test('a phone opens on the upload screen, and Import Roster shows the open import', async ({ browser }) => {
    const context = await browser.newContext(PHONE);
    const page = await context.newPage();
    await open(page);
    await expect(page.getByText('Drag & drop your Excel or CSV file')).toBeVisible();
    await page.getByRole('button', { name: 'Import Roster' }).click();
    await expect(page.getByRole('button', { name: /^Import \d+ Ready Records$/ })).toBeVisible();
    await context.close();
  });
});
