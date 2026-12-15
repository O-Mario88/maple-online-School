/**
 * School Growth end to end on the real build: the school's headteacher sees the open term as the design shows it (the
 * School Network figures brought forward beyond the school's records, the reasons with small groups merged into
 * Other, and the insights the API draws from the school's profile), moves through the tabs, exports the term's totals
 * and looks at the term before; on a phone the page opens on the same figures. Nothing is changed.
 */
import { readFileSync } from 'node:fs';

import { expect, type Page, test } from '@playwright/test';

import { DESKTOP, PHONE, settle, signIn } from './kit';
import { sql } from './records';

async function open(page: Page): Promise<void> {
  await signIn(page, 'INSTITUTION');
  await page.goto('/admin/growth');
  await settle(page);
}

test.describe('School Growth on the API', () => {
  test.beforeAll(() => {
    expect(sql(`SELECT count(*) FROM school_brought_forward WHERE page = 'growth'`).trim(), 'Seed the design database first (npm run db:design)').not.toBe('0');
  });

  test('a headteacher sees the term as the design shows it, opens the tabs, exports and looks at the term before', async ({ browser }) => {
    const context = await browser.newContext({ ...DESKTOP, acceptDownloads: true });
    const page = await context.newPage();
    await open(page);

    // The open term's figures, the reasons with the small groups merged, and the insights from the profile.
    await expect(page.getByText('12,480').first()).toBeVisible();
    await expect(page.getByText('4,620')).toBeVisible();
    await expect(page.getByText('Conversion Rate: 8.4%')).toBeVisible();
    await expect(page.getByText('Other', { exact: true })).toBeVisible();
    await expect(page.getByText('Sign language support')).toHaveCount(0);
    await expect(page.getByText('Your profile is 92% complete.')).toBeVisible();
    await expect(page.getByText('Highlight your STEM programme.')).toBeVisible();

    // The tabs show the profile's sections and the school's campaigns.
    await page.getByRole('tab', { name: 'Profile Performance' }).click();
    await expect(page.getByText('Facilities & Gallery')).toBeVisible();
    await page.getByRole('tab', { name: 'Campaign Performance' }).click();
    await expect(page.getByText(/applications$/).first()).toBeVisible();
    await page.getByRole('tab', { name: 'Overview' }).click();

    // Export Report saves the term's totals, and nothing about any visitor.
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export Report' }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe('school-growth-report.csv');
    const report = readFileSync(await file.path(), 'utf8');
    expect(report).toContain('Recommendation Clicks,4620,3397');
    expect(report).toContain('Other,6');
    expect(report).not.toMatch(/@/);

    // The term before holds none of the open term's figures.
    await page.getByRole('button', { name: /Term 3, 2026/ }).first().click();
    await page.getByText('Term 2, 2026', { exact: true }).last().click();
    await expect(page.getByRole('button', { name: /Term 2, 2026/ }).first()).toBeVisible();
    await expect(page.getByText('3,397')).toBeVisible();
    await expect(page.getByText('Conversion Rate: 8.4%')).toHaveCount(0);
    await context.close();
  });

  test('a phone opens on the same figures', async ({ browser }) => {
    const context = await browser.newContext(PHONE);
    const page = await context.newPage();
    await open(page);
    await expect(page.getByText('12,480').first()).toBeVisible();
    await expect(page.getByText('Your profile is 92% complete.')).toBeVisible();
    await context.close();
  });
});
