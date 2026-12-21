/**
 * Fees & Finance end to end on the real build: the school's bursar, whom Maple's finance policy lets change its
 * fees, sees the open term as the design shows it (the design's totals, brought forward beyond the school's records,
 * and its fee structures saying who pays them), adds a fee item for day scholars in the primary classes, and looks at
 * another term, which holds none of the brought-forward figures; on a phone the page opens for the headteacher on the
 * same totals and the design's menu.
 *
 * Afterwards the test deletes the fee item it added, so the design database still matches the design.
 */
import { expect, type Page, test } from '@playwright/test';

import { DESKTOP, PHONE, type Role, settle, signIn } from './kit';
import { sql } from './records';

const FEE = 'E2E Uniform Fee';

async function open(page: Page, role: Role = 'INSTITUTION'): Promise<void> {
  await signIn(page, role);
  await page.goto('/admin/finance/fees');
  await settle(page);
}

test.describe('Fees & Finance on the API', () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeAll(() => {
    expect(sql(`SELECT count(*) FROM school_brought_forward WHERE page = 'fees'`).trim(), 'Seed the design database first (npm run db:design)').not.toBe('0');
  });

  test.afterAll(() => {
    sql(`DELETE FROM fin_fee_items WHERE name = '${FEE}'`);
  });

  test('the bursar sees the term as the design shows it, adds a fee item and looks at another term', async ({ browser }) => {
    const context = await browser.newContext(DESKTOP);
    const page = await context.newPage();
    await open(page, 'ACCOUNTANT');

    // The open term: the design's totals, and the fee structures as the design lists them.
    await expect(page.getByText('UGX 185,600,000')).toBeVisible();
    await expect(page.getByText('78% of target')).toBeVisible();
    await expect(page.getByText('1,248').first()).toBeVisible();
    await expect(page.getByText('Main Campus')).toBeVisible();
    await expect(page.getByText('Boarding Students')).toBeVisible();
    await expect(page.getByText('Secondary 1').first()).toBeVisible();

    // A fee for day scholars in the primary classes is saved with who pays it, and listed.
    await page.getByRole('button', { name: 'Add Fee Item' }).click();
    await page.getByRole('textbox', { name: 'Fee name' }).fill(FEE);
    await page.getByRole('textbox', { name: 'Amount (UGX)' }).fill('85,000');
    await page.getByText('Primary', { exact: true }).last().click();
    await page.getByText('Day Scholars', { exact: true }).last().click();
    await page.getByRole('button', { name: 'Add fee', exact: true }).click();
    await expect.poll(() => sql(`SELECT applies_to || ' ' || grade_group FROM fin_fee_items WHERE name = '${FEE}'`).trim()).toBe('day Primary');
    await page.getByRole('tab', { name: 'Fee Structures' }).click();
    await expect(page.getByText(FEE, { exact: true })).toBeVisible();
    await expect(page.getByText('Day Scholars').first()).toBeVisible();

    // Another term holds none of the open term's figures.
    await page.getByRole('tab', { name: 'Overview' }).click();
    await page.getByRole('button', { name: /Term 3, 2026/ }).first().click();
    await expect(page.getByRole('button', { name: /Term 3, 2026/ })).toHaveCount(0);
    await expect(page.getByText('UGX 185,600,000')).toHaveCount(0);
    await context.close();
  });

  test('a phone opens on the same totals and the design’s menu', async ({ browser }) => {
    const context = await browser.newContext(PHONE);
    const page = await context.newPage();
    await open(page);
    await expect(page.getByText('UGX 185.6M')).toBeVisible();
    await page.getByRole('button', { name: /^Fee Structures/ }).click();
    await expect(page.getByText(/Tuition Fee/).first()).toBeVisible();
    await context.close();
  });
});
