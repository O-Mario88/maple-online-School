import type { Invoice, Payment } from '@/lib/finance/fees';

import { adaptFees, adaptReport, type MonthlyReport, type TermProgress, termLabel } from './fees-data';
import { dueLabel, money, outstanding, progressLine } from './fees-words';

const progress: TermProgress = {
  child_id: 2,
  child_name: 'Daniel',
  child_full_name: 'Daniel Okello',
  level: 'Senior 3',
  term: { id: 1, name: 'Term 3 2026', start: '2026-10-19', end: '2027-01-17' },
  terms: [
    { id: 1, name: 'Term 3 2026', start: '2026-10-19', end: '2027-01-17' },
    { id: 8, name: 'Term 2 2026', start: '2026-05-25', end: '2026-08-21' },
  ],
  live_attended: 18,
  live_held: 20,
  skills_mastered: 12,
  assignments_passed: 9,
  assignments_marked: 10,
  books_read: 6,
  highlight: { subject: 'Mathematics', from_pct: 88, to_pct: 92 },
  home_prompt: 'Ask Daniel to walk you through Quadratic Equations.',
};

const invoice = (over: Partial<Invoice> = {}): Invoice =>
  ({
    id: 14,
    school: 1,
    student: 2,
    student_name: 'Daniel Okello',
    term: 1,
    class: 4,
    number: 'INV-2026-00492',
    currency: 'UGX',
    total_minor: 650000,
    paid_minor: 400000,
    credited_minor: 0,
    balance_minor: 250000,
    status: 'partially_paid',
    due_date: '2026-11-15',
    created_at: '2026-10-19T05:00:00Z',
    voided_at: null,
    lines: [
      { id: 1, fee_item: 1, description: 'Tuition', amount_minor: 500000 },
      { id: 2, fee_item: 2, description: 'Learning materials', amount_minor: 100000 },
      { id: 3, fee_item: 3, description: 'Activities', amount_minor: 50000 },
    ],
    ...over,
  }) as Invoice;

const payment = (id: number, method: string, amount: number, at: string): Payment =>
  ({ id, method, amount_minor: amount, currency: 'UGX', status: 'successful', receipt_number: `RCT-${id}`, completed_at: at, created_at: at }) as Payment;

describe('the Fees & learning progress page from the API', () => {
  const today = new Date('2026-12-18T10:00:00+03:00');
  const payments = [payment(9, 'mtn_momo', 150000, '2026-11-10T10:00:00+03:00'), payment(8, 'airtel_money', 250000, '2026-10-15T10:00:00+03:00')];

  it('draws the child’s term invoice, payments and learning as the design does', () => {
    const f = adaptFees({ progress, invoices: [invoice(), invoice({ id: 3, term: 8, number: 'INV-2026-00100' })], payments, today });
    expect(f.learner).toBe('Daniel Okello');
    expect(f.level).toBe('Senior 3');
    expect(adaptFees({ progress: { ...progress, level: 'S3' }, invoices: [], payments: [], today }).level).toBe('Senior 3');
    expect(f.term).toBe('Term 3, 2026');
    expect(f.terms).toEqual(['Term 3, 2026', 'Term 2, 2026']);
    expect(f.invoice.number).toBe('INV-2026-00492');
    expect(f.invoice.lines.map((l) => [l.label, l.amount])).toEqual([
      ['Tuition', 500000],
      ['Learning materials', 100000],
      ['Activities', 50000],
    ]);
    expect(money(outstanding(f), f.currency)).toBe('UGX 250,000');
    expect(dueLabel(f)).toBe('Overdue · 15 Nov');
    expect(f.payments).toEqual([
      { id: 9, date: '10 Nov 2026', method: 'MTN Mobile Money', amount: 150000 },
      { id: 8, date: '15 Oct 2026', method: 'Airtel Money', amount: 250000 },
    ]);
    expect(f.learning).toEqual({ liveAttended: 18, liveHeld: 20, skills: 12, passed: 9, marked: 10, books: 6 });
    expect(progressLine(f)).toBe('Daniel’s maths score rose from 88% to 92% this term.');
    expect(f.prompt).toBe('Ask Daniel to walk you through Quadratic Equations.');
  });

  it('counts bursaries as settled, and is not overdue before the due date', () => {
    const f = adaptFees({ progress, invoices: [invoice({ credited_minor: 50000, balance_minor: 200000 })], payments, today: new Date('2026-11-01T10:00:00+03:00') });
    expect(outstanding(f)).toBe(200000);
    expect(dueLabel(f)).toBe('Due · 15 Nov');
  });

  it('says when a term has no invoice, and leaves out void ones', () => {
    const f = adaptFees({ progress, invoices: [invoice({ status: 'void' })], payments: [], today });
    expect(f.invoice.number).toBe('');
    expect(outstanding(f)).toBe(0);
    expect(dueLabel(f)).toBe('');
  });

  it('writes a term as the design does', () => {
    expect(termLabel('Term 3 2026')).toBe('Term 3, 2026');
    expect(termLabel('Term 1, 2027')).toBe('Term 1, 2027');
  });
});

describe('the monthly report from the API', () => {
  it('names the month and writes its marks and feedback as the report draws them', () => {
    const api: MonthlyReport = {
      child_id: 2,
      child_name: 'Daniel',
      month: '2026-12',
      month_name: 'December 2026',
      mastered: [{ subject: 'Mathematics', topic: 'Factorising Expressions' }],
      improvements: [{ subject: 'Mathematics', from_pct: 88, to_pct: 92.4 }],
      feedback: [{ subject: 'Mathematics', work: 'Factorising — Exercise', teacher: 'Mr. Okello', comment: 'Strong working.', date: '2026-12-11' }],
      support: [{ subject: 'Physics', topic: 'Motion' }],
    };
    const r = adaptReport(api);
    expect(r.month).toBe('December');
    expect(r.monthName).toBe('December 2026');
    expect(r.improvements).toEqual([{ subject: 'Mathematics', from: 88, to: 92 }]);
    expect(r.feedback[0].date).toBe('11 Dec');
    expect(r.mastered).toEqual(api.mastered);
    expect(r.support).toEqual(api.support);
  });
});
