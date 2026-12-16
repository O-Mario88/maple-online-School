/**
 * Admissions & Leads end to end on the real build: the school's headteacher sees the seeded term as the design shows
 * it, moves an inquiry whose family authorised contact on to Contacted (one whose family didn't can't be moved),
 * exports the term's inquiries for a stated purpose, schedules a campaign and looks back at last term; on a phone the
 * page opens on the same pipeline.
 *
 * Afterwards the test puts the inquiry back where the seed had it and deletes the campaign and the export log it
 * made, so the design database still matches the design.
 */
import { expect, type Page, test } from '@playwright/test';

import { DESKTOP, PHONE, settle, signIn } from './kit';
import { sql } from './records';

const MOVED = 'INQ-26405';
const CAMPAIGN = 'E2E Open Day';
const PURPOSE = 'E2E follow-up calls';

const stageOf = (ref: string) => sql(`SELECT stage FROM school_inquiries WHERE ref = '${ref}'`).trim();

async function open(page: Page): Promise<void> {
  await signIn(page, 'INSTITUTION');
  await page.goto('/admin/admissions');
  await settle(page);
}

test.describe('Admissions & Leads on the API', () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeAll(() => {
    expect(stageOf(MOVED), 'Seed the design database first (npm run db:design): it holds the sample inquiries').toBe('Contact Authorized');
  });

  test.afterAll(() => {
    sql(`UPDATE school_inquiries SET stage = 'Contact Authorized', moved_at = NULL, moved_by = NULL WHERE ref = '${MOVED}'`);
    sql(`DELETE FROM school_campaigns WHERE title = '${CAMPAIGN}'`);
    sql(`DELETE FROM school_inquiry_exports WHERE purpose = '${PURPOSE}'`);
  });

  test('a headteacher moves an authorised inquiry on, exports, schedules a campaign and looks at last term', async ({ browser }) => {
    const context = await browser.newContext({ ...DESKTOP, acceptDownloads: true });
    const page = await context.newPage();
    await open(page);

    // The seeded term, as the design shows it.
    await expect(page.getByRole('button', { name: /Term 3, 2026/ })).toBeVisible();
    await expect(page.getByText('8.4%')).toBeVisible();
    await expect(page.getByText('+317 more')).toBeVisible();

    // A family that hasn't authorised contact stays at New, with no details shown.
    await page.getByRole('button', { name: /^Nalongo M\.,/ }).click();
    await expect(page.getByText(/hasn’t authorised contact from your school/)).toBeVisible();
    await expect(page.getByRole('button', { name: /^Move to/ })).toHaveCount(0);
    await page.getByRole('button', { name: 'Close' }).click();

    // A family that authorised email shows their email only, and moves on to Contacted.
    await page.getByRole('button', { name: /^Akello R\.,/ }).click();
    await expect(page.getByText('akello.family@example.com')).toBeVisible();
    await page.getByRole('button', { name: 'Move to Contacted' }).click();
    await expect.poll(() => stageOf(MOVED)).toBe('Contacted');
    await expect(page.getByRole('button', { name: 'Move to Interested' })).toBeVisible();
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page.getByText('247', { exact: true })).toBeVisible();

    // An export needs a purpose, saves the file and is logged.
    await page.getByRole('button', { name: 'Export' }).first().click();
    await page.getByRole('textbox', { name: 'Export purpose' }).fill(PURPOSE);
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export' }).last().click();
    expect((await download).suggestedFilename()).toBe('admissions-inquiries.csv');
    expect(sql(`SELECT count FROM school_inquiry_exports WHERE purpose = '${PURPOSE}'`).trim()).toBe('18');

    // A campaign is scheduled and listed first.
    await page.getByRole('button', { name: 'Create Campaign' }).click();
    await page.getByRole('textbox', { name: 'Campaign title' }).fill(CAMPAIGN);
    await page.getByRole('button', { name: 'Schedule campaign' }).click();
    await expect(page.getByText(CAMPAIGN)).toBeVisible();
    await expect(page.getByText('Admissions announcement')).toBeVisible();
    expect(sql(`SELECT status FROM school_campaigns WHERE title = '${CAMPAIGN}'`).trim()).toBe('Scheduled');

    // Last term: its own figures, and no inquiries held for it.
    await page.getByRole('button', { name: /Term 3, 2026/ }).click();
    await expect(page.getByRole('button', { name: /Term 2, 2026/ })).toBeVisible();
    await expect(page.getByText('229', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Akello R\.,/ })).toHaveCount(0);
    await context.close();
  });

  test('a phone opens on the same pipeline', async ({ browser }) => {
    const context = await browser.newContext(PHONE);
    const page = await context.newPage();
    await open(page);
    await expect(page.getByText('Admissions & Leads').first()).toBeVisible();
    await expect(page.getByRole('button', { name: /^Nalongo M\.,/ })).toBeVisible();
    await context.close();
  });
});
