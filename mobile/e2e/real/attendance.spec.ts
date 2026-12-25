/**
 * Attendance & QR Access end to end on the real build: the school's headteacher sees the school day as the design
 * shows it (the registers and gate scans of the day with what was brought forward, the latest scans with their
 * faces, the day's alerts and the trend's averages), lists every grade and each teacher's day, looks at the school day
 * before and opens the QR Scanner from the scanner panel; on a phone the page opens on the same day, saves the day's
 * report and opens Communication to notify parents. Nothing is changed.
 */
import { readFileSync } from 'node:fs';

import { expect, type Page, test } from '@playwright/test';

import { DESKTOP, PHONE, settle, signIn } from './kit';
import { sql } from './records';

/** A day as the page's date picker names it, "Thu, Dec 10, 2026", in Kampala. */
const pickerLabel = (d: Date): string =>
  d.toLocaleDateString('en-US', { timeZone: 'Africa/Kampala', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });

async function open(page: Page): Promise<void> {
  await signIn(page, 'INSTITUTION');
  await page.goto('/admin/attendance');
  await settle(page);
}

test.describe('Attendance & QR Access on the API', () => {
  test.beforeAll(() => {
    expect(sql(`SELECT count(*) FROM school_brought_forward WHERE page = 'attendance'`).trim(), 'Seed the design database first (npm run db:design)').not.toBe('0');
    // The seed stores the design's school day as the day it runs, and the page opens on today.
    const seeded = sql(`SELECT max((scanned_at AT TIME ZONE 'Africa/Kampala')::date) = (now() AT TIME ZONE 'Africa/Kampala')::date FROM school_gate_scans`).trim();
    expect(seeded, "The design database holds another day's attendance: seed it again today (npm run db:design)").toBe('t');
  });

  test('a headteacher sees the day as the design shows it, lists every grade, looks at the day before and opens the scanner', async ({ browser }) => {
    const context = await browser.newContext(DESKTOP);
    const page = await context.newPage();
    await open(page);

    // The day's figures, the trend's averages, the latest scans with faces and the day's alerts.
    await expect(page.getByText('1,248').first()).toBeVisible();
    await expect(page.getByText('Present: 1,181 (94.6%)')).toBeVisible();
    await expect(page.getByText('99.2%')).toBeVisible();
    await expect(page.getByText('Students (Avg. 94.7%)')).toBeVisible();
    await expect(page.getByText('Mathematics Teacher')).toBeVisible();
    await expect(page.getByText('7:18 AM')).toBeVisible();
    await expect(page.getByText('Grace Akol – Late (3rd time this week)')).toBeVisible();
    await expect(page.getByText('28 sent today')).toBeVisible();
    await expect
      .poll(() => page.locator('img[src*="/api/v1/media/"]').evaluateAll((imgs) => imgs.filter((i) => (i as HTMLImageElement).naturalWidth > 0).length))
      .toBeGreaterThan(0);

    // View All lists every grade the school teaches; Show Less goes back to the design's six.
    await expect(page.getByText('Senior 3', { exact: true })).toHaveCount(0);
    await page.getByText('View All').first().click();
    await expect(page.getByText('Senior 3', { exact: true })).toBeVisible();
    await page.getByText('Show Less').click();
    await expect(page.getByText('Senior 3', { exact: true })).toHaveCount(0);

    // View All under the teachers lists each teacher's day: in on time, on leave, or not in yet.
    await page.getByText('View All').nth(1).click();
    await expect(page.getByText('Mrs. Nambooze', { exact: true })).toBeVisible();
    await expect(page.getByText('On leave').first()).toBeVisible();
    await expect(page.getByText('Mr. Henry Ochan', { exact: true })).toBeVisible();
    await page.getByText('Show Less').click();
    await expect(page.getByText('Mrs. Nambooze', { exact: true })).toHaveCount(0);

    // The school day before holds none of today's records.
    const today = pickerLabel(new Date());
    await page.getByRole('button', { name: today }).first().click();
    const options = page.getByText(/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), /);
    await options.filter({ hasNotText: today }).last().click();
    await expect(page.getByRole('button', { name: today })).toHaveCount(0);
    await expect(page.getByText('Present: 1,181 (94.6%)')).toHaveCount(0);
    await expect(page.getByText('Daniel Okello')).toHaveCount(0);

    // The scanner panel opens the QR Scanner.
    await page.getByRole('button', { name: 'Tap the frame to open the scanner' }).click();
    await expect(page).toHaveURL(/\/admin\/scan/);
    await context.close();
  });

  test('a phone opens on the same day, saves the report and opens Communication', async ({ browser }) => {
    const context = await browser.newContext({ ...PHONE, acceptDownloads: true });
    const page = await context.newPage();
    await open(page);
    await expect(page.getByText('1,248').first()).toBeVisible();
    await expect(page.getByText('94.6% present')).toBeVisible();
    await expect(page.getByText(`${pickerLabel(new Date())}  •  Main Campus`)).toBeVisible();

    // Attendance Reports saves the day's figures, grades and teachers, and names no learner.
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Attendance Reports' }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe('attendance-report.csv');
    const report = readFileSync(await file.path(), 'utf8');
    expect(report).toContain('Students present,1181');
    expect(report).toContain('Mrs. Nambooze,On leave,');
    expect(report).not.toContain('Daniel Okello');

    await page.getByRole('button', { name: 'Notify Parents' }).click();
    await expect(page).toHaveURL(/\/messages/);
    await context.close();
  });
});
