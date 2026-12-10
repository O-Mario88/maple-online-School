import type { components } from '@/lib/api/schema';

import { ledgerDesign, ledgerPercent, ledgerTrendMax, phoneRecent } from './ledger-design';

type ApiLedger = components['schemas']['StudentLedger'];

const tx = (over: Partial<ApiLedger['transactions'][number]>): ApiLedger['transactions'][number] => ({
  journal: 1,
  date: '2026-10-11T08:00:00+03:00',
  description: '',
  type: 'Payment',
  method: '-',
  reference: '-',
  debit_minor: 0,
  credit_minor: 0,
  balance_minor: 0,
  by: 'System',
  payment: null,
  invoice: null,
  ...over,
});

const api: ApiLedger = {
  school: 1,
  currency: 'UGX',
  student: { id: 7, name: 'Daniel Okello', admission: 'MLP-UG-2026-004812', class: 'Primary 4A', residence: 'day', active: true, photo_url: '/api/v1/media/p/?sig=1' },
  term: { id: 3, name: 'Term 3 2026', start: '2026-10-11', end: '2027-01-09' },
  totals: { fees_minor: 1200000, paid_minor: 970000, outstanding_minor: 130000, adjusted_minor: 100000, refunded_minor: 0 },
  breakdown: [
    { item: 'Tuition Fee', amount_minor: 450000, paid_minor: 450000, status: 'Paid' },
    { item: 'Boarding Fee', amount_minor: 0, paid_minor: 0, status: 'N/A' },
  ],
  trend: [
    { month: '2026-10', paid_minor: 0, outstanding_minor: 1100000 },
    { month: '2026-11', paid_minor: 970000, outstanding_minor: 130000 },
  ],
  transactions: [
    tx({ journal: 0, type: 'Balance', description: 'Opening Balance' }),
    tx({ type: 'Invoice', description: 'Invoice INV-000001 (Term 3 2026)', reference: 'INV-000001', debit_minor: 1200000, balance_minor: -1200000, invoice: 9 }),
    tx({ date: '2026-10-15T10:00:00+03:00', type: 'Adjustment', description: 'Partial Scholarship', reference: 'ADJ-000001', credit_minor: 100000, balance_minor: -1100000, by: 'Mary N.' }),
    tx({ date: '2026-11-14T10:00:00+03:00', description: 'Bank Transfer Payment', method: 'Bank Transfer', reference: 'UTB789012', credit_minor: 300000, balance_minor: -800000, payment: 4, invoice: 9 }),
    tx({ date: '2026-11-19T10:00:00+03:00', description: 'Mobile Money Payment', method: 'MTN Mobile Money', reference: 'MTN123456', credit_minor: 450000, balance_minor: -350000, payment: 5, invoice: 9 }),
  ],
};

describe('the Student Ledger design on the API', () => {
  const l = ledgerDesign(api, 'http://api');

  it('names the learner as the design does', () => {
    expect(l.student).toEqual({ name: 'Daniel Okello', adm: 'MLP-UG-2026-004812', code: 'MLP-UG-2026-004812', cls: 'Primary 4A', type: 'Day Scholar', avatar: { uri: 'http://api/api/v1/media/p/?sig=1' } });
  });

  it('keeps the totals, numbered breakdown and transactions', () => {
    expect(l.totals).toEqual({ fees: 1200000, paid: 970000, outstanding: 130000, adjusted: 100000, refunded: 0 });
    expect(l.breakdown[1]).toEqual({ n: 2, item: 'Boarding Fee', amount: 0, paid: 0, status: 'N/A' });
    expect(l.transactions[3]).toEqual({ n: 4, date: 'Nov 14, 2026', desc: 'Bank Transfer Payment', type: 'Payment', method: 'Bank Transfer', ref: 'UTB789012', debit: 0, credit: 300000, balance: -800000, by: 'System' });
  });

  it('charts the months in thousands', () => {
    expect(l.trend).toEqual({ labels: ['Oct', 'Nov'], payments: [0, 970], outstanding: [1100, 130] });
    expect(ledgerTrendMax(l.trend)).toBe(1100);
    expect(ledgerTrendMax({ labels: [], payments: [970], outstanding: [130] })).toBe(1000);
  });

  it('lists the four latest postings for the phone, newest first', () => {
    const recent = phoneRecent(l.transactions);
    expect(recent.map((r) => r.title)).toEqual(['Mobile Money Payment', 'Bank Transfer', 'Adjustment', 'Invoice INV-000001']);
    expect(recent[0]).toMatchObject({ body: 'MTN • Ref: MTN123456', when: 'Nov 19, 2026', amount: '+ 450,000', type: 'Payment', tone: 'orange', icon: 'wallet' });
    expect(recent[3]).toMatchObject({ body: 'Term 3 2026', amount: '- 1,200,000', tone: 'blue' });
  });

  it('gives a share of the fees as a whole percent', () => {
    expect(ledgerPercent(970000, 1200000)).toEqual({ label: '81%', value: 0.81 });
    expect(ledgerPercent(5, 0)).toEqual({ label: '0%', value: 0 });
  });

  it('draws an initial for a learner without a photo', () => {
    expect(ledgerDesign({ ...api, student: { ...api.student, photo_url: null, residence: 'boarding' } }, 'http://api').student).toMatchObject({ avatar: null, type: 'Boarder' });
  });
});
