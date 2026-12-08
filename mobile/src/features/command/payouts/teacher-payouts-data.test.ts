/** Maple Command's teacher payouts from the API: the headline figures, who is owed, and each withdrawal. */
import { payoutsFromApi, type PayoutsApi } from './teacher-payouts-data';

const API: PayoutsApi = {
  currency: 'UGX',
  totals: { owed_minor: 1_080_000, escrow_minor: 1_020_000, paid_out_minor: 250_000, teachers_owed: 1 },
  teachers: [
    { teacher: 4, name: 'Grace Namuli', earned_minor: 1_330_000, escrow_minor: 1_020_000, paid_out_minor: 250_000, owed_minor: 1_080_000 },
    { teacher: 9, name: 'Peter Atim', earned_minor: 0, escrow_minor: 300_000, paid_out_minor: 0, owed_minor: 0 },
  ],
  payouts: [
    { id: 31, teacher: 4, name: 'Grace Namuli', provider: 'mtn', destination: '•••• 3456', amount_minor: 250_000, status: 'completed', reference: 'PO-20261201-31', created_at: '2026-12-01T06:24:00Z' },
    { id: 32, teacher: 4, name: 'Grace Namuli', provider: 'bank', destination: '•••• 5678', amount_minor: 80_000, status: 'processing', reference: 'PO-20261202-32', created_at: '2026-12-02T13:05:00Z' },
  ],
};

describe('teacher payouts from the API', () => {
  it('gives the four headline figures in shillings, with no minor unit', () => {
    const v = payoutsFromApi(API);
    expect(v.kpis.map((k) => [k.label, k.value])).toEqual([
      ['Owed to Teachers', 'UGX 1,080,000'],
      ['Held in Escrow', 'UGX 1,020,000'],
      ['Paid Out', 'UGX 250,000'],
      ['Teachers Owed', '1'],
    ]);
  });

  it('lists each teacher with what they earned, hold in escrow, withdrew and are owed', () => {
    const [grace, peter] = payoutsFromApi(API).teachers;
    expect(grace).toEqual({ key: '4', name: 'Grace Namuli', earned: 'UGX 1,330,000', escrow: 'UGX 1,020,000', paidOut: 'UGX 250,000', owed: 'UGX 1,080,000', isOwed: true });
    expect(peter.isOwed).toBe(false);
  });

  it('names each withdrawal’s method and status, and dates it in East Africa Time', () => {
    const [paid, pending] = payoutsFromApi(API).payouts;
    expect(paid).toEqual({ key: '31', name: 'Grace Namuli', method: 'MTN MoMo', destination: '•••• 3456', amount: 'UGX 250,000', status: 'Paid', tone: 'green', reference: 'PO-20261201-31', when: 'Tue, 1 Dec 2026 · 9:24 AM' });
    expect(pending.method).toBe('Bank transfer');
    expect(pending.status).toBe('Processing');
    expect(pending.tone).toBe('orange');
  });
});
