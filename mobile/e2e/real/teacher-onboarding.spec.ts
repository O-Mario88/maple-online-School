/**
 * Teacher onboarding, end to end on the real build: a new teacher account applies to teach, Maple
 * Command's Teacher Verification Queue declines it with a reason on a desk, the teacher reads the reason
 * and sends it again, and the queue approves it on a phone, which makes the account a verified teacher.
 *
 * The account is made for this run (POST /auth/register/) and its answers, photo and documents are sent
 * through the API, as the phone apps cannot upload them; the teacher submits in the browser. Afterwards
 * the test deletes the account and the rows tied to it (its application, documents and inbox notes go
 * with the account).
 */
import { type Browser, expect, type Page, test } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { deflateSync } from 'node:zlib';

import { API, DESKTOP, PHONE, settle, signIn } from './kit';
import { sql, textbox } from './records';

const REASON = 'Your government ID copy was not readable. Please upload a clearer scan.';
const OPEN_FIRST = /^Open the ID and every academic certificate before you approve\./;

interface Teacher {
  id: number;
  email: string;
  password: string;
  name: string;
  first: string;
}

const json = (token?: string) => ({ 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) });

/** A new teacher account with an unguessable password, its email marked verified. */
async function register(): Promise<Teacher> {
  const stamp = Date.now().toString(36);
  const first = 'Esther';
  const t = { email: `onboarding.${stamp}@example.com`, password: `Mp-${randomBytes(12).toString('hex')}`, name: `${first} Onboarding ${stamp}`, first };
  const res = await fetch(`${API}/api/v1/auth/register/`, {
    method: 'POST',
    headers: json(),
    body: JSON.stringify({ email: t.email, full_name: t.name, country_code: 'UG', password: t.password, role: 'teacher' }),
  });
  if (res.status !== 201) throw new Error(`The design API refused the test teacher's sign-up (${res.status}).`);
  const id = Number(sql(`SELECT id FROM accounts_user WHERE email = '${t.email}'`).trim());
  sql(`UPDATE accounts_user SET email_verified = true, email_verified_at = COALESCE(email_verified_at, now()) WHERE id = ${id}`);
  return { ...t, id };
}

/** Deletes the test teacher. Their application, its documents and their inbox notes cascade with the account. */
function remove(id: number): void {
  sql(`DELETE FROM profile_photos WHERE user_id = ${id}`);
  sql(`DELETE FROM media_files WHERE owner_id = ${id}`);
  sql(`DELETE FROM accounts_teacherprofile WHERE user_id = ${id}`);
  sql(`DELETE FROM accounts_user WHERE id = ${id}`);
}

async function tokens(t: Teacher): Promise<{ access: string; refresh: string }> {
  const res = await fetch(`${API}/api/v1/auth/token/`, { method: 'POST', headers: json(), body: JSON.stringify({ email: t.email, password: t.password }) });
  if (!res.ok) throw new Error(`The test teacher could not sign in (${res.status}).`);
  return (await res.json()) as { access: string; refresh: string };
}

async function call<T>(token: string, method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API}/api/v1${path}`, { method, headers: json(token), body: body === undefined ? undefined : JSON.stringify(body) });
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status}`);
  return (await res.json()) as T;
}

async function upload<T>(token: string, path: string, name: string, type: string, bytes: Uint8Array<ArrayBuffer>): Promise<T> {
  const form = new FormData();
  form.append('file', new Blob([bytes], { type }), name);
  const res = await fetch(`${API}/api/v1${path}`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: form });
  if (!res.ok) throw new Error(`POST ${path}: ${res.status}`);
  return (await res.json()) as T;
}

/** A plain 64-pixel square PNG in Maple's navy, for the profile photo. */
function photo(size = 64): Uint8Array<ArrayBuffer> {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf: Buffer) => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (kind: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(kind, 'ascii'), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: size }, () => [45, 74, 110]).flat())]);
  const pixels = deflateSync(Buffer.concat(Array.from({ length: size }, () => row)));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), chunk('IDAT', pixels), chunk('IEND', Buffer.alloc(0))]);
}

const PDF = new TextEncoder().encode('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');

/** Fills in every step of the application through the API, as the teacher would on the web. */
async function fillApplication(token: string): Promise<void> {
  await call(token, 'PUT', '/teacher-application/', {
    answers: {
      dial_code: '+256',
      phone: '772000111',
      country: 'UG',
      city: 'Gulu',
      birth_date: '1990-04-12',
      gender: 'female',
      bio: 'Mathematics teacher preparing learners for UCE and UACE.',
      subjects: ['Mathematics', 'Physics'],
      curricula: ['uneb'],
      levels: ['lower_secondary', 'a_level'],
      modes: ['live'],
      languages: ['english'],
      other_language: '',
      experience: '6_10',
      occupation: 'classroom_teacher',
      education: [{ level: 'bachelors', title: 'BSc. Education', institution: 'Makerere University', year: 2013 }],
      certificates: [],
      work: [{ institution: 'Kampala Hill School', role: 'Mathematics Teacher', from: 2014, to: 0 }],
    },
  });
  const media = await upload<{ id: string }>(token, '/media/', 'photo.png', 'image/png', photo());
  await call(token, 'PUT', '/media/profile-photo/', { media: media.id });
  for (const kind of ['government_id', 'academic']) await upload(token, `/teacher-application/documents/?kind=${kind}`, `${kind}.pdf`, 'application/pdf', PDF);
  const app = await call<{ missing: string[] }>(token, 'GET', '/teacher-application/');
  expect(app.missing).toEqual([]);
}

/** Opens a page signed in as the test teacher, at `path`. */
async function asTeacher(browser: Browser, t: Teacher, path: string): Promise<Page> {
  const page = await (await browser.newContext(DESKTOP)).newPage();
  await page.goto('/sign-in');
  await settle(page, 15_000);
  const { refresh } = await tokens(t);
  await page.evaluate((token) => sessionStorage.setItem('maple.refresh', token), refresh);
  await page.goto(path);
  await settle(page);
  return page;
}

/** Opens the queue signed in as Maple's administrator, on a desk or a phone, and finds the teacher. */
async function asAdmin(browser: Browser, t: Teacher, phone: boolean): Promise<Page> {
  const page = await (await browser.newContext(phone ? PHONE : DESKTOP)).newPage();
  await signIn(page, 'ADMIN');
  await page.goto('/command/trust-queue');
  await settle(page);
  await page.getByPlaceholder(/^Search (by )?name, ID, country or subject/).fill(t.name);
  await page.getByRole('button', { name: phone ? new RegExp(`^${t.name}`) : `Review ${t.name}` }).first().click();
  return page;
}

/** The teacher ticks both confirmations on Review & Submit and sends the application. */
async function submit(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Go to Review & Submit' }).click();
  await page.getByRole('checkbox', { name: /accurate and complete/ }).click();
  await page.getByRole('checkbox', { name: /Terms of Service/ }).click();
  await page.getByRole('button', { name: 'Submit Application' }).click();
  await expect(page.getByText('Maple is reviewing your application')).toBeVisible();
}

test('a teacher applies, Maple declines with a reason, they send it again, and Maple approves them', async ({ browser }) => {
  const teacher = await register();
  try {
    await fillApplication((await tokens(teacher)).access);

    await test.step('the teacher submits their application', async () => {
      await submit(await asTeacher(browser, teacher, '/teachers/apply'));
    });

    await test.step('Maple declines it on a desk, with a reason', async () => {
      const page = await asAdmin(browser, teacher, false);
      await expect(page.getByRole('button', { name: /government_id\.pdf/ })).toBeVisible();
      await page.getByRole('button', { name: 'Reject', exact: true }).click();
      const confirm = page.getByRole('button', { name: 'Reject', exact: true }).last();
      await expect(confirm).toBeDisabled();
      await textbox(page, 'Reason').fill(REASON);
      await confirm.click();
      await expect(page.getByText(`${teacher.name} declined. Maple told them your reason in their inbox.`)).toBeVisible();
    });

    await test.step('the teacher reads why and sends it again', async () => {
      const page = await asTeacher(browser, teacher, '/teachers/apply');
      await expect(page.getByText('Maple declined your application')).toBeVisible();
      await expect(page.getByText(REASON).first()).toBeVisible();
      await submit(page);
    });

    await test.step('Maple approves it on a phone', async () => {
      const page = await asAdmin(browser, teacher, true);
      const approve = page.getByRole('button', { name: 'Approve & Activate' });
      // Maple approves nobody whose ID and certificates it hasn't opened (acceptance audit A92).
      await approve.click();
      await expect(page.getByText(OPEN_FIRST)).toBeVisible();
      for (const paper of ['government_id.pdf', 'academic.pdf']) {
        await page.getByRole('button', { name: new RegExp(`${paper} Not checked yet`) }).click();
        await expect(page.getByRole('button', { name: new RegExp(`${paper} Opened`) })).toBeVisible();
        await page.bringToFront();
      }
      await approve.click();
      await expect(page.getByText(`${teacher.name} approved. They're now a verified teacher and Maple told them in their inbox.`)).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    });

    await test.step('the teacher is a verified teacher', async () => {
      const page = await asTeacher(browser, teacher, '/teachers/apply');
      await expect(page.getByText("You're a verified teacher on Maple")).toBeVisible();
      await page.goto('/teach/verification');
      await settle(page);
      // The Verification page is the approved design: its profile card's badge reads Verified.
      await expect(page.getByText('Verified', { exact: true })).toBeVisible();
      await expect(page.getByText('Unverified', { exact: true })).toHaveCount(0);
    });
  } finally {
    remove(teacher.id);
  }
});
