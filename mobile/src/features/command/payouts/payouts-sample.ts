/** A payouts page as the Go API answers it, for the tests: the seeded figures, a short queue and its lists. */
import type { PayoutsApi } from './payouts-data';

const spark = (points: readonly number[]) => points.map((p) => p * 100_000_000);

export const PAYOUTS_API: PayoutsApi = {
  as_of: '2026-12-09',
  figures: {
    teachers: 12_480, previous_teachers: 12_235, approved: 11_872, previous_approved: 11_526, approved_ugx: 1_840_000_000, previous_approved_ugx: 1_752_380_952,
    pending: 608, previous_pending: 691, pending_ugx: 213_000_000, previous_pending_ugx: 206_796_117, retrying: 187, previous_retrying: 173,
    disputes: 24, previous_disputes: 23, today_ugx: 276_000_000, previous_today_ugx: 246_428_571, transfers: 11_872,
    refunds: 42, refunds_completed: 31, refunds_processing: 8, refunds_waiting: 3,
  },
  sparks: { approved: spark([3, 4, 3.6, 5, 4.8, 6, 6.4, 7, 8.4]), pending: spark([4, 3.2, 4.4, 3.8, 5, 4.6, 5.6, 5.2, 6.2]), today: spark([2, 3, 2.6, 3.8, 3.4, 4.6, 4.2, 5.6, 6.6]) },
  queue: [
    { reference: 'PO-1001', teacher: 'Sarah Namubiru', school: 'Green Valley Academy', amount_ugx: 3_250_000, method: 'MoMo', risk: 'High', status: 'Pending',
      submitted_at: '2026-12-09T06:24:00Z', photo_url: '/api/v1/site/assets/payouts/pp-sarah.png', approvals: [] },
    { reference: 'PO-1004', teacher: 'Peter Atim', school: 'Hope International', amount_ugx: 950_000, method: 'Stripe', risk: 'Low', status: 'Pending',
      submitted_at: '2026-12-09T04:45:00Z', photo_url: '', approvals: [] },
    { reference: 'PO-1006', teacher: 'Daniel Mugisha', school: 'Cornerstone Academy', amount_ugx: 2_750_000, method: 'MoMo', risk: 'High', status: 'Awaiting 2nd',
      submitted_at: '2026-12-09T03:55:00Z', photo_url: '', approvals: ['Samuel Mugisha'] },
  ],
  disbursements: [{ reference: 'PAY-20261208-001', amount_ugx: 2_750_000, method: 'MoMo', status: 'Completed', at: '2026-12-08T13:15:00Z' }],
  retries: [
    { txn: 'TXN-784532', amount_ugx: 950_000, attempts: 2, status: 'Retrying', next_at: '2026-12-09T07:00:00Z' },
    { txn: 'TXN-784533', amount_ugx: 1_200_000, attempts: 3, status: 'Manual Review', next_at: '2026-12-09T05:00:00Z' },
  ],
  disputes: [{ reference: 'DS-20261209-001', issue: 'Payment not received', status: 'Open', opened_at: '2026-12-09T06:10:00Z' }],
  me: 'Grace Admin',
  admins: ['Grace Admin', 'Samuel Mugisha', 'Mary N.'],
  dual_limit_ugx: 2_000_000,
  max_attempts: 3,
};
