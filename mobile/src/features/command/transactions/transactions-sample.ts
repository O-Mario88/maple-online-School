/** An answer from GET /api/v1/command/transactions/ for the tests: four payments on Dec 9, 2026. */
import type { TransactionsApi } from './transactions-data';

const txn = (over: Partial<TransactionsApi['transactions'][number]>): TransactionsApi['transactions'][number] => ({
  key: 'maple-1', id: 1, source: 'maple', reference: 'TRX-9F72D3A1', at: '2026-12-09T06:14:00Z', customer: 'Green Valley School',
  customer_kind: 'Institution', customer_ref: 'SCH-00184', photo_url: '', type: 'Subscription', provider: 'Stripe', amount_ugx: 1_200_000,
  refunded_ugx: 0, status: 'Successful', settled: true, has_email: false, through_gateway: true, pending_refund: null, ...over,
});

export const TRANSACTIONS_API: TransactionsApi = {
  as_of: '2026-12-09',
  from: '2026-11-09',
  figures: {
    value_ugx: 4_862_750_000, count: 4878, successful: 4723, pending: 86, failed: 42, refunded: 27, refunded_ugx: 18_750_000, chargebacks: 6,
    chargeback_ugx: 4_200_000, previous: { value_ugx: 4_326_290_036, count: 4340, successful: 4133 },
  },
  volume: [
    { day: '2026-11-09', label: true, value_ugx: 130_000_000, count: 430 },
    { day: '2026-11-11', label: false, value_ugx: 170_000_000, count: 520 },
    { day: '2026-12-09', label: true, value_ugx: 400_000_000, count: 840 },
  ],
  by_provider: [
    { provider: 'Stripe', value_ugx: 1_720_000_000 },
    { provider: 'Flutterwave', value_ugx: 1_008_500_000 },
    { provider: 'Paystack', value_ugx: 612_750_000 },
    { provider: 'Mobile Money', value_ugx: 578_000_000 },
    { provider: 'Pesapal', value_ugx: 350_000_000 },
    { provider: 'Bank Transfer', value_ugx: 320_000_000 },
    { provider: 'Cash', value_ugx: 3_500_000 },
    { provider: 'Others', value_ugx: 270_000_000 },
  ],
  mrr: { mrr_ugx: 468_750_000, last_month_ugx: 432_426_199 },
  transactions: [
    txn({}),
    txn({
      key: 'maple-2', id: 2, reference: 'TRX-7A61B9E2', at: '2026-12-09T05:47:00Z', customer: 'Amina N.', customer_kind: 'Learner', customer_ref: 'LRN-045772',
      photo_url: '/api/v1/site/assets/payers/trx-7a61b9e2.png', type: 'Learner Plan', provider: 'Paystack', amount_ugx: 50_000, has_email: true,
    }),
    txn({ key: 'maple-3', id: 3, reference: 'BNK-20261209-1', at: '2026-12-08T20:30:00Z', customer: 'Hope Primary School', customer_ref: '', type: 'Manual Payment', provider: 'Bank Transfer', amount_ugx: 2_500_000, settled: false, through_gateway: false }),
    txn({ key: 'fee-7', id: 7, source: 'school', reference: 'RCT-000001', at: '2026-10-13T07:00:00Z', customer: 'Parent – Grace N.', customer_kind: 'Parent', customer_ref: 'PRN-000003', type: 'School Fee', provider: 'Mobile Money', amount_ugx: 450_000, through_gateway: false }),
  ],
};
