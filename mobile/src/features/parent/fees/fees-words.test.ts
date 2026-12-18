import { parent } from '@/mock/portal';

import { dueLabel, money, outstanding, paidShare, progressLine, subjectInSentence } from './fees-words';

describe('the Fees & learning progress words', () => {
  const f = parent.fees;

  it('reads the reference figures as the design shows them', () => {
    expect(money(outstanding(f), f.currency)).toBe('UGX 250,000');
    expect(paidShare(f)).toBe(62);
    expect(dueLabel(f)).toBe('Overdue · 15 Nov');
    expect(progressLine(f)).toBe('Daniel’s maths score rose from 88% to 92% this term.');
  });

  it('uses the learner’s name, never a pronoun', () => {
    expect(progressLine({ ...f, learner: 'Grace Nakato', highlight: { subject: 'English', from: 70, to: 81 } })).toBe(
      'Grace’s English score rose from 70% to 81% this term.',
    );
    expect(progressLine({ ...f, highlight: null })).toBe('Here is what Daniel did with Term 3, 2026.');
  });

  it('writes subjects as a sentence does', () => {
    expect(subjectInSentence('Mathematics')).toBe('maths');
    expect(subjectInSentence('Biology')).toBe('biology');
    expect(subjectInSentence('Kiswahili')).toBe('Kiswahili');
  });

  it('says when the fees are paid or simply due', () => {
    expect(dueLabel({ ...f, invoice: { ...f.invoice, paid: f.invoice.total } })).toBe('Paid in full');
    expect(dueLabel({ ...f, invoice: { ...f.invoice, overdue: false } })).toBe('Due · 15 Nov');
    expect(money(1234567, 'UGX')).toBe('UGX 1,234,567');
  });
});
