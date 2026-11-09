/**
 * Gate G5, the create forms (audit TC-002, T-01): a double-click or a fast double tap on a form's
 * button must save one record. Port of the teacher-controls journeys that saved assignments, family
 * conversations, family notes and lessons twice. Each press goes through to the design API for real;
 * the test counts the POSTs the page sent and their Idempotency-Keys, then asks the API how many
 * records carry this run's marker. Afterwards it deletes exactly the rows it made, by id.
 *
 * The two money forms are pressed too (double-click and triple tap, both widths), with their requests
 * held and aborted as in money.spec.ts, so no money is recorded.
 */
import { type Locator, type Page, test } from '@playwright/test';

import { accessToken, holdToLimits, settle, signIn } from './kit';
import { apiGet, everyPage, fieldAbove, type Gesture, HOLD_MS, holdPosts, idList, keepRuns, openPaymentSheet, type Paged, press, SETTLE_MS, sql, textbox, watchPosts, WIDTHS } from './records';

// A learner in the design teacher's class 1 (O-Level Mathematics), with a confirmed parent.
const CLASS_ID = 1;
const LEARNER = { id: 7, name: 'Grace N.' };

/** One create form: how to fill it, its button, its POST, and the records the API holds for a marker. */
interface Form {
  name: string;
  post: RegExp;
  fill: (page: Page, marker: string) => Promise<Locator>;
  saved: (token: string, marker: string) => Promise<number[]>;
  remove: (ids: readonly number[], marker: string) => void;
}

const tomorrow = () => new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);

const FORMS: readonly Form[] = [
  {
    name: 'assignment',
    post: /^\/api\/v1\/assessments\/assessment\/$/,
    fill: async (page, marker) => {
      await page.goto('/new-assignment');
      await settle(page);
      await textbox(page, 'Title').fill(marker);
      await textbox(page, 'Instructions').fill('Questions 1 to 5 on page 12.');
      // A draft, so no learner is told about a test record.
      await page.getByRole('switch', { name: 'Publish now' }).click();
      return page.getByRole('button', { name: 'Save draft' });
    },
    saved: async (token, marker) => (await everyPage<{ id: number; title: string }>(token, '/api/v1/assessments/assessment/')).filter((a) => a.title === marker).map((a) => a.id),
    remove: (ids) => void sql(`DELETE FROM assessments_assessment WHERE id = ANY(${idList(ids)})`),
  },
  {
    name: 'conversation',
    post: /^\/api\/v1\/messages\/threads\/$/,
    fill: async (page, marker) => {
      await page.goto(`/messages/new?student=${LEARNER.id}&name=${encodeURIComponent(LEARNER.name)}`);
      await settle(page);
      await textbox(page, 'Subject').fill(marker);
      await textbox(page, 'Message').fill(`${marker}: is all well at home?`);
      return page.getByRole('button', { name: 'Send' });
    },
    saved: async (token, marker) => (await everyPage<{ id: number; subject: string }>(token, '/api/v1/messages/threads/')).filter((t) => t.subject === marker).map((t) => t.id),
    remove: (ids, marker) => {
      sql(`DELETE FROM inbox_notifications WHERE id = ANY(${idList(notesAbout(marker))})`);
      sql(`DELETE FROM msg_messages WHERE thread_id = ANY(${idList(ids)})`);
      sql(`DELETE FROM msg_threads WHERE id = ANY(${idList(ids)})`);
    },
  },
  {
    name: 'family note',
    post: /^\/api\/v1\/insights\/interventions\/$/,
    fill: async (page, marker) => {
      await page.goto(`/learners/${CLASS_ID}`);
      await settle(page);
      // The learner's own card (the innermost block with her name and the button): the class lists
      // learners by need, so after a recent note she is not always first.
      const message = page.getByRole('button', { name: 'Message the family' });
      const card = page.locator('div').filter({ has: page.getByText(LEARNER.name, { exact: true }) }).filter({ has: message }).last();
      await card.getByRole('button', { name: 'Message the family' }).click();
      await textbox(page, 'Message the family').fill(marker);
      return page.getByRole('button', { name: 'Send' });
    },
    saved: async (token, marker) => (await apiGet<Paged<{ id: number; note: string }>>(token, `/api/v1/insights/interventions/?student=${LEARNER.id}`)).results.filter((n) => n.note === marker).map((n) => n.id),
    remove: (ids, marker) => {
      sql(`DELETE FROM inbox_notifications WHERE id = ANY(${idList(notesAbout(marker))})`);
      sql(`DELETE FROM insight_interventions WHERE id = ANY(${idList(ids)})`);
    },
  },
  {
    name: 'lesson',
    post: /^\/api\/v1\/lessons\/lesson\/$/,
    fill: async (page, marker) => {
      await page.goto('/learn/live');
      await settle(page);
      await textbox(page, 'Title').fill(marker);
      await textbox(page, 'Date (YYYY-MM-DD)').fill(tomorrow());
      await textbox(page, 'Time (HH:MM)').fill('08:00');
      return page.getByRole('button', { name: 'Save as draft' });
    },
    saved: async (token, marker) => (await everyPage<{ id: number; title: string }>(token, '/api/v1/lessons/lesson/')).filter((l) => l.title === marker).map((l) => l.id),
    remove: (ids) => void sql(`DELETE FROM lessons_lesson WHERE id = ANY(${idList(ids)})`),
  },
];

/** The family's in-app notes that carry this run's marker (sent by the conversation and the family note). */
function notesAbout(marker: string): number[] {
  const out = sql(`SELECT id FROM inbox_notifications WHERE title LIKE '%${marker}%' OR body LIKE '%${marker}%'`);
  return out.split('\n').filter(Boolean).map(Number);
}

test.describe.configure({ timeout: 600_000 });
test.use({ actionTimeout: 30_000 });

test('create forms save one record per double press (TC-002)', async ({ browser }) => {
  const token = await accessToken('TEACHER');
  const runs: { press: string; requests: number; keys: number; records: number }[] = [];
  const made: { form: Form; ids: number[]; marker: string; keys: string[] }[] = [];
  try {
    for (const [width, options] of WIDTHS) {
      for (const gesture of ['double-click', 'double tap'] as const) {
        const context = await browser.newContext(options);
        const page = await context.newPage();
        await signIn(page, 'TEACHER');
        for (const form of FORMS) {
          const marker = `T01 ${form.name} ${width} ${gesture} ${Date.now().toString(36)}`;
          const button = await form.fill(page, marker);
          const seen = watchPosts(page, form.post);
          await press(page, button, gesture);
          await page.waitForTimeout(SETTLE_MS);
          const ids = await form.saved(token, marker);
          made.push({ form, ids, marker, keys: [...seen.keys] });
          runs.push({ press: `${form.name} ${width} ${gesture}`, requests: seen.requests, keys: seen.keys.size, records: ids.length });
        }
        await context.close();
      }
    }
  } finally {
    for (const m of made) {
      if (m.ids.length) m.form.remove(m.ids, m.marker);
    }
    // The API's stored answers for this run's keys (each one a random key this run's presses made).
    const keys = made.flatMap((m) => m.keys).filter((k) => /^app-[a-z0-9-]+$/.test(k));
    if (keys.length) sql(`DELETE FROM idempotent_requests WHERE key = ANY('{${keys.join(',')}}'::text[])`);
  }
  keepRuns('doubleSubmit.createForms', runs);
  holdToLimits('doubleSubmit.createForms', {
    presses: runs.length,
    extraRequests: runs.reduce((n, r) => n + Math.abs(r.requests - 1), 0),
    extraKeys: runs.reduce((n, r) => n + Math.abs(r.keys - 1), 0),
    extraRecords: runs.reduce((n, r) => n + Math.abs(r.records - 1), 0),
  });
});

test('money forms send one request per hurried press, at both widths (PV-001, PC-001)', async ({ browser }) => {
  const runs: { press: string; requests: number; keys: number }[] = [];
  /** Presses a money button with its POSTs held and aborted, and records what it sent. */
  const measure = async (page: Page, glob: string, button: Locator, label: string, gesture: Gesture) => {
    const seen = await holdPosts(page, glob);
    await press(page, button, gesture);
    await page.waitForTimeout(HOLD_MS + 1_000);
    await page.unroute(glob);
    runs.push({ press: label, requests: seen.requests, keys: seen.keys.size });
  };
  for (const [width, options] of WIDTHS) {
    for (const gesture of ['double-click', 'triple tap'] as const) {
      const context = await browser.newContext(options);
      const school = await context.newPage();
      await signIn(school, 'INSTITUTION');
      // The Fees & Finance board's "Record a payment" sheet: a quick action on a desktop, the phone
      // menu on a phone (audit SC-018).
      await school.goto('/admin/finance/fees');
      await settle(school);
      await openPaymentSheet(school, width);
      await textbox(school, 'Learner or invoice number').fill('INV-000015');
      await school.getByRole('button', { name: /owed$/ }).first().click();
      await textbox(school, 'Amount (UGX)').fill('100');
      await measure(school, '**/api/v1/finance/payments/', school.getByRole('button', { name: /^Record payment$/ }), `record payment sheet ${width} ${gesture}`, gesture);
      // The Fees page's "Record a payment" card, at both widths.
      await school.goto('/fees');
      await settle(school);
      const record = school.getByRole('button', { name: /^Record payment$/ });
      await (await fieldAbove(school.getByRole('textbox', { name: 'Amount (UGX)' }), record)).fill('100');
      await measure(school, '**/api/v1/finance/payments/', record, `record payment card ${width} ${gesture}`, gesture);

      const parent = await context.newPage();
      await signIn(parent, 'PARENT');
      await parent.goto('/fees');
      await settle(parent);
      await parent.getByRole('button', { name: 'Pay INV-000004' }).click();
      await textbox(parent, /^Amount/).fill('1,000');
      await textbox(parent, 'Mobile money number').fill('+256700000000');
      await measure(parent, '**/finance/payments/checkout/', parent.getByRole('button', { name: 'Send payment prompt' }), `payment prompt ${width} ${gesture}`, gesture);
      await context.close();
    }
  }
  keepRuns('doubleSubmit.moneyForms', runs);
  holdToLimits('doubleSubmit.moneyForms', {
    presses: runs.length,
    extraRequests: runs.reduce((n, r) => n + Math.abs(r.requests - 1), 0),
    extraKeys: runs.reduce((n, r) => n + Math.abs(r.keys - 1), 0),
  });
});
