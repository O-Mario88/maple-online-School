/** The invoices the payment tests use, looked up rather than named, so a new seed can number and settle them as it likes. */
import type { Page } from '@playwright/test';

import { accessToken, settle } from './kit';
import { everyPage, sql } from './records';

const SCHOOL = 'Kampala Hill School';
const PAYABLE = `('issued', 'partially_paid')`;

/** One of the design school's invoices with money still owed. */
export function owedInvoice(): { number: string; school: number } {
  const [number, school] = sql(`SELECT i.number, i.school_id FROM fin_invoices i JOIN institutions_institution s ON s.id = i.school_id
    WHERE s.name = '${SCHOOL}' AND i.status IN ${PAYABLE} ORDER BY i.id LIMIT 1`).trim().split('|');
  if (!number) throw new Error('The design school has no invoice with money owed.');
  return { number, school: Number(school) };
}

/** Opens the design parent's payment form, for a child who owes fees, from their Fees page. */
export async function openParentPayment(page: Page): Promise<void> {
  const invoices = await everyPage<{ student: number; balance_minor: number }>(await accessToken('PARENT'), '/api/v1/finance/invoices/');
  const child = invoices.find((i) => i.balance_minor > 0)?.student;
  if (!child) throw new Error("None of the design parent's children owes fees.");
  await page.goto(`/fees?learner=${child}`);
  await settle(page);
  await page.getByRole('button', { name: 'Pay fees' }).first().click();
}
