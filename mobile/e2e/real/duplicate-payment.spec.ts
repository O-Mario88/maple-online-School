/**
 * Audit PV-001 on the real build, with real payments (T-01).
 *
 * 1. A double-click or a triple tap on "Record payment", at 1440 and 390 px, saves one payment: the
 *    Fees & Finance sheet (a quick action on a desktop, the phone menu on a phone, audit SC-018) and the
 *    Fees page card. The test counts the POSTs, their Idempotency-Keys and the payments the API holds.
 * 2. A second identical cash payment within 2 minutes needs explicit confirmation: the form asks
 *    "Record it again?" and the API holds the payment (still one); "Record again" records it (two).
 *
 * Both sign in as the school's Bursar: under Maple's finance policy only the finance team records money, so the
 * head teacher's account is refused.
 *
 * Afterwards each test deletes exactly the rows it made, by id (payments, their journals, the family's
 * notes, the stored answers) and puts back the status of any invoice they changed.
 */
import { expect, type Page, test } from '@playwright/test';

import { accessToken, DESKTOP, holdToLimits, PHONE, settle, signIn } from './kit';
import { everyPage, fieldAbove, type Gesture, idList, keepRuns, openPaymentSheet, press, sql, textbox, watchPosts, WIDTHS } from './records';

type ApiPayment = { id: number; invoice: number | null; amount_minor: number; school: number };
type ApiInvoice = { id: number; number: string; school: number };

type SurfaceName = 'Fees & Finance sheet' | 'Fees page card';

/** One way to record cash: fills the form with the amount and presses its "Record payment" button. */
interface Surface {
  name: SurfaceName;
  width: string;
  fill: (page: Page, amount: string) => Promise<void>;
}

const SURFACES: readonly Surface[] = [
  {
    name: 'Fees & Finance sheet',
    width: '1440',
    fill: async (page, amount) => {
      await openPaymentSheet(page, '1440');
      await textbox(page, 'Learner or invoice number').fill('INV-000015');
      await page.getByRole('button', { name: /owed$/ }).first().click();
      await textbox(page, 'Amount (UGX)').fill(amount);
      await page.getByRole('button', { name: /^Record payment$/ }).click();
    },
  },
  {
    name: 'Fees & Finance sheet',
    width: '390',
    fill: async (page, amount) => {
      await openPaymentSheet(page, '390');
      await textbox(page, 'Learner or invoice number').fill('INV-000015');
      await page.getByRole('button', { name: /owed$/ }).first().click();
      await textbox(page, 'Amount (UGX)').fill(amount);
      await page.getByRole('button', { name: /^Record payment$/ }).click();
    },
  },
  {
    name: 'Fees page card',
    width: '390',
    fill: async (page, amount) => {
      const button = page.getByRole('button', { name: /^Record payment$/ });
      await (await fieldAbove(page.getByRole('textbox', { name: 'Amount (UGX)' }), button)).fill(amount);
      await button.click();
    },
  },
];

const ROUTE: Readonly<Record<SurfaceName, string>> = { 'Fees & Finance sheet': '/admin/finance/fees', 'Fees page card': '/fees' };
const SETTLE_MS = 2_000;
// Each case's amount is one no one else enters, so cases can't trip each other's 2-minute window.
const HURRIED_AMOUNTS = { low: 141, high: 171 };
const DUPLICATE_AMOUNTS = { low: 131, high: 135 };

test.describe.configure({ timeout: 600_000 });
test.use({ actionTimeout: 30_000 });

/** The design school's payments made after this point, and a clean-up that deletes them and restores invoice statuses. */
async function paymentRun() {
  const token = await accessToken('ACCOUNTANT');
  const started = sql('SELECT now()').trim();
  const school = (await everyPage<ApiInvoice>(token, '/api/v1/finance/invoices/')).find((i) => i.number === 'INV-000015')?.school;
  if (!school) throw new Error('The design school has no INV-000015.');
  const statuses = sql(`SELECT id || ':' || status FROM fin_invoices WHERE school_id = ${Math.trunc(school)}`).split('\n').filter(Boolean);
  const payments = () => everyPage<ApiPayment>(token, `/api/v1/finance/payments/?school=${school}`);
  const before = Math.max(0, ...(await payments()).map((p) => p.id));
  const mine = async (amount: number) => (await payments()).filter((p) => p.id > before && p.amount_minor === amount);
  /** Deletes this run's payments whose amounts lie in the range. */
  const cleanUp = async ({ low, high }: { low: number; high: number }) => {
    const ids = (await payments()).filter((p) => p.id > before && p.amount_minor >= low && p.amount_minor <= high).map((p) => p.id);
    if (ids.length) deletePayments(ids, statuses, started);
  };
  return { mine, cleanUp };
}

test('a hurried press on "Record payment" saves one payment, at both widths (PV-001, SC-018)', async ({ browser }) => {
  const { mine, cleanUp } = await paymentRun();
  const runs: { press: string; requests: number; keys: number; payments: number }[] = [];
  let amount = HURRIED_AMOUNTS.low;
  try {
    for (const [width, options] of WIDTHS) {
      for (const gesture of ['double-click', 'triple tap'] as const satisfies readonly Gesture[]) {
        const context = await browser.newContext(options);
        const page = await context.newPage();
        await signIn(page, 'ACCOUNTANT');
        for (const surface of ['Fees & Finance sheet', 'Fees page card'] as const) {
          amount += 2;
          await page.goto(ROUTE[surface]);
          await settle(page);
          const button = page.getByRole('button', { name: /^Record payment$/ });
          if (surface === 'Fees & Finance sheet') {
            await openPaymentSheet(page, width);
            await textbox(page, 'Learner or invoice number').fill('INV-000015');
            await page.getByRole('button', { name: /owed$/ }).first().click();
            await textbox(page, 'Amount (UGX)').fill(String(amount));
          } else {
            await (await fieldAbove(page.getByRole('textbox', { name: 'Amount (UGX)' }), button)).fill(String(amount));
          }
          const seen = watchPosts(page, /^\/api\/v1\/finance\/payments\/$/);
          await press(page, button.first(), gesture);
          await page.waitForTimeout(SETTLE_MS);
          runs.push({ press: `${surface} ${width} ${gesture}`, requests: seen.requests, keys: seen.keys.size, payments: (await mine(amount)).length });
        }
        await context.close();
      }
    }
  } finally {
    await cleanUp(HURRIED_AMOUNTS);
  }
  keepRuns('duplicatePayment.hurried', runs);
  expect(runs).toHaveLength(8);
  holdToLimits('duplicatePayment.hurried', {
    presses: runs.length,
    extraRequests: runs.reduce((n, r) => n + Math.abs(r.requests - 1), 0),
    extraKeys: runs.reduce((n, r) => n + Math.abs(r.keys - 1), 0),
    extraPayments: runs.reduce((n, r) => n + Math.abs(r.payments - 1), 0),
  });
});

test('a second identical payment within 2 minutes waits for "Record again" (PV-001)', async ({ browser }) => {
  const { mine, cleanUp } = await paymentRun();
  const runs: { case: string; askedAgain: number; afterAsk: number; afterConfirm: number }[] = [];
  try {
    for (const [i, s] of SURFACES.entries()) {
      // One amount per case, so cases can't trip each other's 2-minute window.
      const amount = DUPLICATE_AMOUNTS.low + i * 2;
      const context = await browser.newContext(s.width === '1440' ? DESKTOP : PHONE);
      const page = await context.newPage();
      await signIn(page, 'ACCOUNTANT');
      for (let press = 0; press < 2; press++) {
        await page.goto(ROUTE[s.name]);
        await settle(page);
        await s.fill(page, String(amount));
        await page.waitForTimeout(SETTLE_MS);
      }
      const question = page.getByText(/was recorded for this invoice at \d\d:\d\d \(RCT-\d+\)\. Record it again\?/);
      const asked = await question.count();
      const afterAsk = (await mine(amount)).length;
      await page.getByRole('button', { name: 'Record again' }).click();
      await page.waitForTimeout(SETTLE_MS);
      runs.push({ case: `${s.name} ${s.width}`, askedAgain: asked, afterAsk, afterConfirm: (await mine(amount)).length });
      await context.close();
    }
  } finally {
    await cleanUp(DUPLICATE_AMOUNTS);
  }
  keepRuns('duplicatePayment', runs);
  expect(runs).toHaveLength(SURFACES.length);
  holdToLimits('duplicatePayment', {
    cases: runs.length,
    notAsked: runs.filter((r) => r.askedAgain !== 1).length,
    recordedBeforeConfirming: runs.filter((r) => r.afterAsk !== 1).length,
    notRecordedOnConfirm: runs.filter((r) => r.afterConfirm !== 2).length,
  });
});

/**
 * Deletes this run's payments by id with what settling them wrote (journal and entries, the family's
 * "Payment received" note, the API's stored answers), then puts back each invoice status that changed.
 * Ledger rows can only be deleted inside an explicit purge.
 */
function deletePayments(ids: readonly number[], statuses: readonly string[], since: string): void {
  const list = idList(ids);
  const restore = statuses.map((row) => row.split(':')).map(([id, status]) => `UPDATE fin_invoices SET status = '${status.replace(/[^a-z_]/g, '')}' WHERE id = ${Math.trunc(Number(id))} AND status <> '${status.replace(/[^a-z_]/g, '')}';`);
  sql(
    [
      'BEGIN;',
      "SET LOCAL maple.ledger_purge = 'on';",
      `CREATE TEMP TABLE t01_payments ON COMMIT DROP AS SELECT id, journal_id, receipt_number, idempotency_key FROM fin_payments WHERE id = ANY(${list});`,
      `DELETE FROM inbox_notifications WHERE kind = 'payment' AND created_at >= '${since.replace(/[^0-9:+. -]/g, '')}'::timestamptz AND title IN (SELECT 'Payment received · ' || receipt_number FROM t01_payments);`,
      'DELETE FROM idempotent_requests WHERE key IN (SELECT idempotency_key FROM t01_payments);',
      'DELETE FROM fin_payments WHERE id IN (SELECT id FROM t01_payments);',
      'DELETE FROM fin_entries WHERE journal_id IN (SELECT journal_id FROM t01_payments);',
      'DELETE FROM fin_journals WHERE id IN (SELECT journal_id FROM t01_payments);',
      ...restore,
      'COMMIT;',
    ].join('\n'),
  );
}
