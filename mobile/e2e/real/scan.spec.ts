/**
 * QR Scanner end to end on the real build: the headteacher opens the design's scanner on the school's day (the
 * school's name, this scanner's counts and its earlier scans), checks a learner in by hand, works offline (the scan is
 * kept on the device through a reload and sent on Sync Now), and the API judges a signed badge. Print QR IDs on the
 * Attendance page saves the school's badges to print. Every scan here is of a learner already counted today, so the
 * API answers it as a repeat and stores nothing.
 */
import { readFileSync } from 'node:fs';

import { expect, type Page, test } from '@playwright/test';

import { accessToken, API, DESKTOP, PHONE, settle, signIn } from './kit';
import { sql } from './records';

const scans = () => sql(`SELECT count(*) FROM school_gate_scans`).trim();

async function open(page: Page): Promise<void> {
  await signIn(page, 'INSTITUTION');
  await page.goto('/admin/scan');
  await settle(page);
}

/** Checks in the learner with this name. The school has a teacher and a classmate who share these names, so the label says who. */
async function checkInByHand(page: Page, name: string, label: RegExp): Promise<void> {
  await page.getByRole('button', { name: 'Manual Check-in' }).click();
  await page.getByLabel('Search a learner or teacher').fill(name.split(' ')[0]);
  await page.getByRole('radio', { name: label }).click();
  await page.getByLabel('Reason for the manual check-in').fill('Left the badge at home');
  await page.getByRole('button', { name: 'Check in' }).click();
}

const kampalaDay = (at: string) => `(${at} AT TIME ZONE 'Africa/Kampala')::date`;
const DAYS_SINCE_SEED = `(${kampalaDay('now()')} - (SELECT max(${kampalaDay('scanned_at')}) FROM school_gate_scans))`;

test.describe('QR Scanner on the API', () => {
  test.beforeAll(() => {
    expect(sql(`SELECT count(*) FROM school_gate_hours`).trim(), 'Seed the design database first (npm run db:design)').not.toBe('0');
    // The seed's scans are of the day it ran. A later run moves them to today, so its learners are in again.
    sql(`UPDATE school_gate_scans SET scanned_at = scanned_at + make_interval(days => ${DAYS_SINCE_SEED}) WHERE ${DAYS_SINCE_SEED} > 0`);
  });

  test('a headteacher sees the day, checks a learner in by hand and works offline', async ({ browser }) => {
    const before = scans();
    const context = await browser.newContext(PHONE);
    const page = await context.newPage();
    await open(page);

    // The school, this scanner's counts and its earlier scans today.
    await expect(page.getByText(/^Main Gate • Kampala Hill School/)).toBeVisible();
    await expect(page.getByText('Daniel Okello').first()).toBeVisible();
    await expect(page.getByText('Grace Akol').first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Online. Tap to go offline' })).toBeVisible();

    // A learner already in today, checked in by hand: the API says so and counts nothing twice.
    await checkInByHand(page, 'Daniel Okello', /^Daniel Okello, Student$/);
    await expect(page.getByText('Verified').or(page.getByText('Late')).first()).toBeVisible();
    expect(scans()).toBe(before);

    // Offline, the scan waits on the device, survives a reload, and Sync Now sends it.
    await page.getByRole('button', { name: 'Online. Tap to go offline' }).click();
    await checkInByHand(page, 'Grace Akol', /^Grace Akol, .*Student$/);
    await expect(page.getByText('Saved offline • Checked when it syncs').first()).toBeVisible();
    await expect(page.getByText('Offline · 1')).toBeVisible();
    await page.reload();
    await settle(page);
    await expect(page.getByText('Offline · 1')).toBeVisible();
    await page.getByRole('button', { name: 'Sync Now' }).click();
    await expect(page.getByRole('button', { name: 'Online. Tap to go offline' })).toBeVisible();
    await expect(page.getByText('Saved offline • Checked when it syncs')).toHaveCount(0);
    expect(scans()).toBe(before);
    await context.close();
  });

  test('the API judges a signed badge and refuses a forged one', async () => {
    const before = scans();
    const token = await accessToken('INSTITUTION');
    const school = sql(`SELECT id FROM institutions_institution WHERE name = 'Kampala Hill School' ORDER BY id LIMIT 1`).trim();
    const learner = Number(sql(`SELECT id FROM accounts_user WHERE email = 'student@maple.school'`).trim());
    const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };
    const badges = (await (await fetch(`${API}/api/v1/schools/${school}/badges/`, { headers })).json()) as { results: { id: number; name: string; code: string }[] };
    const daniel = badges.results.find((b) => b.id === learner);
    expect(daniel?.code).toMatch(/^MPL1\./);

    const send = async (code: string, key: string) =>
      (await (
        await fetch(`${API}/api/v1/schools/${school}/scanner/scans/`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ code, mode: 'entry', client_key: key, scanned_at: new Date().toISOString() }),
        })
      ).json()) as { result: string; duplicate: boolean; person: { name: string } | null; message: string };

    const real = await send(daniel!.code, `e2e-${Date.now()}-a`);
    expect(real.person?.name).toBe('Daniel Okello');
    expect(real.duplicate).toBe(true);

    const forged = await send(`${daniel!.code.slice(0, -2)}xx`, `e2e-${Date.now()}-b`);
    expect(forged.result).toBe('denied');
    expect(forged.person).toBeNull();
    expect(scans()).toBe(before);
  });

  test('Print QR IDs saves the school’s badges to print', async ({ browser }) => {
    const context = await browser.newContext({ ...DESKTOP, acceptDownloads: true });
    const page = await context.newPage();
    await signIn(page, 'INSTITUTION');
    await page.goto('/admin/attendance');
    await settle(page);
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Print QR IDs' }).first().click();
    const file = await download;
    expect(file.suggestedFilename()).toBe('qr-badges.html');
    const html = readFileSync(await file.path(), 'utf8');
    expect(html).toContain('<svg');
    expect(html).toContain('Daniel Okello');
    expect(html).not.toContain('MPL1.');
    await context.close();
  });
});
