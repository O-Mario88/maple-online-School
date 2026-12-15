import { schoolDay } from '@/lib/format/dates';

import type { ArrearsRow, FeeNames, Invoice, PaymentRow } from './fees-overview';

/**
 * The Fees page's downloads, as CSV a bursar opens in a spreadsheet: the arrears and payments
 * lists, and the four reports on the Reports tab (collections by grade, arrears ageing, the daily
 * cash book and mobile money settlements). Dates are the school's (Kampala) calendar days.
 */

/** A spreadsheet cell: quoted when it holds a comma, quote or line break. */
function cell(value: string | number | null): string {
  const text = value === null ? '' : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function csv(header: readonly string[], rows: readonly (readonly (string | number | null)[])[]): string {
  return [header, ...rows].map((r) => r.map(cell).join(',') + '\r\n').join('');
}

const sum = (values: readonly number[]): number => values.reduce((total, v) => total + v, 0);
const oldestFirst = (a: PaymentRow, b: PaymentRow) => Date.parse(a.at) - Date.parse(b.at);

/** The arrears list as CSV, for a spreadsheet or the bursar's records. */
export function arrearsCsv(rows: readonly ArrearsRow[]): string {
  return csv(['Learner', 'Class', 'Owed (UGX)', 'Days overdue', 'Level'], rows.map((a) => [a.name, a.cls, a.amount, a.days, a.level]));
}

/** Payments as CSV, dated by the school's calendar. */
export function paymentsCsv(rows: readonly PaymentRow[]): string {
  return csv(['Date', 'Learner', 'Class', 'Amount (UGX)', 'Method', 'Receipt'], rows.map((p) => [schoolDay(p.at), p.name, p.cls, p.amount, p.method, p.receipt]));
}

/** How long debts have run: the bands a bursar reports to the board. */
const AGE_BANDS: readonly { label: string; upTo: number }[] = [
  { label: '0–30', upTo: 30 },
  { label: '31–60', upTo: 60 },
  { label: '61–90', upTo: 90 },
  { label: 'Over 90', upTo: Number.POSITIVE_INFINITY },
];

export function arrearsAgeingCsv(rows: readonly ArrearsRow[]): string {
  let from = 0;
  const bands = AGE_BANDS.map((band) => {
    const inBand = rows.filter((a) => a.days >= from && a.days <= band.upTo);
    from = band.upTo + 1;
    return [band.label, inBand.length, sum(inBand.map((a) => a.amount))] as const;
  });
  return csv(['Days overdue', 'Learners', 'Owed (UGX)'], bands);
}

/** Money received each day: what the cash book and bank deposits are checked against. */
export function cashBookCsv(rows: readonly PaymentRow[]): string {
  const byDay = new Map<string, PaymentRow[]>();
  for (const p of [...rows].sort(oldestFirst)) byDay.set(schoolDay(p.at), [...(byDay.get(schoolDay(p.at)) ?? []), p]);
  return csv(['Date', 'Payments', 'Received (UGX)'], [...byDay.entries()].map(([day, list]) => [day, list.length, sum(list.map((p) => p.amount))]));
}

const MOBILE_NETWORKS: ReadonlySet<string> = new Set(['MTN Mobile Money', 'Airtel Money']);

/** Mobile money payments, to match against the networks' settlement statements. */
export function mobileMoneyCsv(rows: readonly PaymentRow[]): string {
  const mobile = rows.filter((p) => MOBILE_NETWORKS.has(p.method)).sort(oldestFirst);
  return csv(['Date', 'Learner', 'Network', 'Amount (UGX)', 'Receipt'], mobile.map((p) => [schoolDay(p.at), p.name, p.method, p.amount, p.receipt]));
}

/** Billed, collected and outstanding for each grade, from the classes the invoices were raised for. */
export function collectionsByGradeCsv(invoices: readonly Invoice[], names: FeeNames = {}): string {
  const level = new Map((names.classes ?? []).map((c) => [c.id, c.class_level_name ?? c.title]));
  const byGrade = new Map<string, Invoice[]>();
  for (const inv of invoices.filter((i) => i.status !== 'void')) {
    const grade = (inv.class != null ? level.get(inv.class) : undefined) ?? 'No class';
    byGrade.set(grade, [...(byGrade.get(grade) ?? []), inv]);
  }
  return csv(
    ['Grade', 'Learners', 'Billed (UGX)', 'Collected (UGX)', 'Outstanding (UGX)'],
    [...byGrade.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([grade, list]) => [grade, new Set(list.map((i) => i.student)).size, sum(list.map((i) => i.total_minor)), sum(list.map((i) => i.paid_minor)), sum(list.map((i) => i.balance_minor))]),
  );
}

/** One line per learner: what they were billed, paid, had waived by bursaries, and still owe. */
export function feeStatementsCsv(invoices: readonly Invoice[]): string {
  const byLearner = new Map<number, Invoice[]>();
  for (const inv of invoices.filter((i) => i.status !== 'void')) byLearner.set(inv.student, [...(byLearner.get(inv.student) ?? []), inv]);
  return csv(
    ['Learner', 'Invoices', 'Billed (UGX)', 'Paid (UGX)', 'Bursaries (UGX)', 'Balance (UGX)'],
    [...byLearner.values()]
      .sort((a, b) => a[0].student_name.localeCompare(b[0].student_name))
      .map((list) => [list[0].student_name, list.map((i) => i.number).join(' '), sum(list.map((i) => i.total_minor)), sum(list.map((i) => i.paid_minor)), sum(list.map((i) => i.credited_minor)), sum(list.map((i) => i.balance_minor))]),
  );
}
