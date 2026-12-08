/** Maple Command's fee payments from the API: the headline figures and each payment across every school. */
import { transactionsFromApi, type TransactionsApi } from './transactions-data';

const API: TransactionsApi = {
  currency: 'UGX',
  totals: { collected_minor: 3_060_000, successful: 7, pending: 1, failed: 1, reversed: 1 },
  transactions: [
    { id: 7, school: 'Kampala Hill School', invoice: 'INV-000007', method: 'cash', provider: '', amount_minor: 300_000, currency: 'UGX', status: 'successful', receipt: 'RCT-000007', failure_reason: '', created_at: '2026-12-01T06:24:00Z', completed_at: '2026-12-01T06:24:00Z' },
    { id: 8, school: 'Kampala Hill School', invoice: 'INV-000008', method: 'mtn_momo', provider: 'sandbox', amount_minor: 350_000, currency: 'UGX', status: 'pending', receipt: null, failure_reason: '', created_at: '2026-12-02T13:05:00Z', completed_at: null },
    { id: 9, school: 'Gulu Parents School', invoice: '', method: 'airtel_money', provider: 'sandbox', amount_minor: 90_000, currency: 'UGX', status: 'failed', receipt: null, failure_reason: 'The payer declined.', created_at: '2026-12-03T08:00:00Z', completed_at: null },
    { id: 10, school: 'Gulu Parents School', invoice: 'INV-000010', method: 'bank', provider: '', amount_minor: 40_000, currency: 'UGX', status: 'reversed', receipt: 'RCT-000010', failure_reason: '', created_at: '2026-12-04T08:00:00Z', completed_at: '2026-12-04T08:00:00Z' },
  ],
};

describe('fee payments from the API', () => {
  it('gives the four headline figures, collected in shillings with no minor unit', () => {
    expect(transactionsFromApi(API).kpis.map((k) => [k.label, k.value])).toEqual([
      ['Collected', 'UGX 3,060,000'],
      ['Successful', '7'],
      ['Waiting on the Payer', '1'],
      ['Failed or Reversed', '2'],
    ]);
  });

  it('names a recorded payment’s school, invoice, method, receipt and date in East Africa Time', () => {
    const [cash] = transactionsFromApi(API).rows;
    expect(cash).toEqual({
      key: '7', school: 'Kampala Hill School', invoice: 'INV-000007', method: 'Cash', provider: 'Recorded by the school',
      amount: 'UGX 300,000', status: 'Paid', tone: 'green', receipt: 'RCT-000007', note: '', when: 'Tue, 1 Dec 2026 · 9:24 AM',
    });
  });

  it('says a collection is waiting, failed and why, or was reversed, and marks the sandbox as a test', () => {
    const [, waiting, failed, reversed] = transactionsFromApi(API).rows;
    expect([waiting.method, waiting.provider, waiting.status, waiting.tone, waiting.receipt]).toEqual(['MTN MoMo', 'Sandbox (test)', 'Waiting on the payer', 'orange', '']);
    expect([failed.method, failed.invoice, failed.status, failed.tone, failed.note]).toEqual(['Airtel Money', 'No invoice', 'Failed', 'red', 'The payer declined.']);
    expect([reversed.method, reversed.status, reversed.tone]).toEqual(['Bank transfer', 'Reversed', 'purple']);
  });
});
