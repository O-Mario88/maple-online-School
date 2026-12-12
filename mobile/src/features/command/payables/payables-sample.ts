/** An answer from GET /api/v1/command/teacher-payables/ for the tests: the design database's register on 9 Dec 2026. */
import type { PayablesApi } from './payables-data';

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const earnings = [0, 0, 190, 230, 240, 250, 270, 275, 290, 300, 330, 360];
const payouts = [0, 0, 120, 150, 165, 170, 175, 180, 210, 220, 260, 280];
const outstanding = [0, 0, 150, 170, 200, 220, 230, 240, 270, 300, 320, 350];
const M = 1_000_000;

export const PAYABLES_API: PayablesApi = {
  as_of: '2026-12-09',
  figures: {
    earned_ugx: 3_486_750_000, paid_ugx: 2_764_600_000, previous_earned_ugx: 2_944_890_203, previous_paid_ugx: 2_364_927_288,
    awaiting_ugx: 356_400_000, reserve_ugx: 148_200_000, dispute_ugx: 24_600_000, liability_ugx: 529_200_000,
    teachers: 1204, eligible: 428, pending: 37, on_hold: 12,
  },
  trend: months.map((label, i) => ({ month: `2026-${String(i + 1).padStart(2, '0')}`, label, earnings_ugx: earnings[i] * M, payouts_ugx: payouts[i] * M, outstanding_ugx: outstanding[i] * M })),
  batches: [
    { reference: 'PB-2026-041', scheduled_on: '2026-12-14', status: 'Scheduled', teachers: 428, amount_ugx: 356_400_000, paid_teachers: 0, paid_ugx: 0, channel: '' },
    { reference: 'PB-2026-042', scheduled_on: '2026-12-21', status: 'Draft', teachers: 37, amount_ugx: 48_200_000, paid_teachers: 0, paid_ugx: 0, channel: '' },
  ],
  approvers: ['Samuel Mugisha (CFO)', 'Esther Achieng (CEO)'],
  awaiting_batches: [],
  teachers: [
    {
      id: 41, code: 'TCH-000184', name: 'Agnes Nanyonjo', subject: 'Mathematics', photo_url: '/api/v1/site/assets/teachers/tch-000184.jpg', sessions: 12,
      earned_ugx: 48_600_000, paid_ugx: 40_000_000, owed_ugx: 8_600_000, awaiting_ugx: 6_000_000, reserve_ugx: 2_600_000, dispute_ugx: 0, hold: '',
      status: 'Eligible', withdrawable_ugx: 6_000_000, method: 'Mobile Money',
    },
    {
      id: 45, code: 'TCH-000338', name: 'Mary Atieno', subject: 'Biology', photo_url: '/api/v1/site/assets/teachers/tch-000338.jpg', sessions: 11,
      earned_ugx: 42_000_000, paid_ugx: 28_000_000, owed_ugx: 14_000_000, awaiting_ugx: 10_000_000, reserve_ugx: 4_000_000, dispute_ugx: 0,
      hold: 'Tax ID (TIN) not on file', status: 'On Hold', withdrawable_ugx: 0, method: 'Mobile Money',
    },
    {
      id: 5, code: 'TCH-000005', name: 'Sarah N.', subject: 'O-Level Mathematics', photo_url: '', sessions: 6, earned_ugx: 2_100_000, paid_ugx: 0,
      owed_ugx: 2_100_000, awaiting_ugx: 2_100_000, reserve_ugx: 0, dispute_ugx: 0, hold: '', status: 'Eligible', withdrawable_ugx: 2_100_000, method: '',
    },
  ],
  min_payout_ugx: 50_000,
  reserve_rate: 0.05,
  dual_approval_above_ugx: 2_000_000,
};
