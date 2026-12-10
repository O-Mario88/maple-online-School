import { billedLearners, exportFileName } from './ledger';
import type { Invoice } from './fees';

const invoice = (id: number, student: number, name: string, total: number, paid: number, status: Invoice['status'] = 'issued'): Invoice => ({
  id,
  school: 1,
  student,
  student_name: name,
  term: null,
  class: null,
  number: `INV-${id}`,
  currency: 'UGX',
  total_minor: total,
  paid_minor: paid,
  credited_minor: 0,
  balance_minor: total - paid,
  status,
  due_date: null,
  created_at: '2026-09-01T08:00:00Z',
  lines: [],
});

describe('billedLearners', () => {
  it('lists each billed learner once, first billed first, with the class of their first invoice, leaving voided invoices out', () => {
    const rows = billedLearners([
      { ...invoice(3, 8, 'Zawadi', 300_000, 300_000, 'paid'), class: 4 },
      { ...invoice(1, 7, 'Amani', 500_000, 200_000, 'partially_paid'), class: 2 },
      { ...invoice(2, 7, 'Amani', 100_000, 0), class: 5 },
      invoice(4, 9, 'Baraka', 900_000, 0, 'void'),
    ]);
    expect(rows).toEqual([
      { student: 7, name: 'Amani', cls: 2, first: 1 },
      { student: 8, name: 'Zawadi', cls: 4, first: 3 },
    ]);
  });
});

describe('exportFileName', () => {
  it('names the CSV after the school and the day, safe for any file system', () => {
    expect(exportFileName('St. Mary’s Kitende', new Date(2026, 10, 3))).toBe('st-mary-s-kitende-journal-2026-11-03.csv');
  });

  it('names other exports by what they hold', () => {
    expect(exportFileName('Kampala Hill', new Date(2026, 10, 7), 'arrears')).toBe('kampala-hill-arrears-2026-11-07.csv');
  });
});
