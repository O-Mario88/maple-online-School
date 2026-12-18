/**
 * The words of the parent's Fees & learning progress page (Edwin, 18 Dec 2026), shared by the design build and the
 * real page so both read the same. No pronouns: Maple doesn't record a learner's gender, so the page uses their name.
 */
import type { ParentFeesData } from '@/features/portal/portalTypes';

/** Subjects named as they are in a sentence; other subjects are written in lower case ("biology"). */
const SENTENCE_NAMES: Readonly<Record<string, string>> = { Mathematics: 'maths', Maths: 'maths' };
const PROPER = /^(English|French|German|Arabic|Latin|Chinese|Kiswahili|Swahili|Luganda|Runyankore|Lusoga|Ateso|Luo|Lugbara|CRE|IRE|ICT)$/;

export function subjectInSentence(subject: string): string {
  if (SENTENCE_NAMES[subject]) return SENTENCE_NAMES[subject];
  return PROPER.test(subject) ? subject : subject.toLowerCase();
}

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

/** "UGX 250,000" (whole shillings, grouped by thousands). */
export function money(amount: number, currency: string): string {
  const sign = amount < 0 ? '-' : '';
  const digits = Math.round(Math.abs(amount)).toString();
  return `${currency} ${sign}${digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
}

/** The progress card's line: the subject that rose most, or a plain line when none rose. */
export function progressLine(f: ParentFeesData): string {
  const name = firstName(f.learner);
  const h = f.highlight;
  if (!h) return `Here is what ${name} did with ${f.term}.`;
  return `${name}’s ${subjectInSentence(h.subject)} score rose from ${h.from}% to ${h.to}% this term.`;
}

export function outstanding(f: ParentFeesData): number {
  return Math.max(0, f.invoice.balance ?? f.invoice.total - f.invoice.paid);
}

/** The share of the invoice paid, as a whole percentage. */
export function paidShare(f: ParentFeesData): number {
  if (f.invoice.total <= 0) return 0;
  return Math.min(100, Math.round((f.invoice.paid / f.invoice.total) * 100));
}

/** The balance card's label: overdue since, due on, or paid. */
export function dueLabel(f: ParentFeesData): string {
  if (!f.invoice.number) return '';
  if (outstanding(f) === 0) return 'Paid in full';
  if (!f.invoice.due) return '';
  return f.invoice.overdue ? `Overdue · ${f.invoice.due}` : `Due · ${f.invoice.due}`;
}
