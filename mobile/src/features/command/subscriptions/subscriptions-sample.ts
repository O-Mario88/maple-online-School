/** An answer from GET /api/v1/command/subscriptions/ for the tests: three schools and two learners on Dec 9, 2026. */
import type { SubscriptionsApi } from './subscriptions-data';

const sub = (over: Partial<SubscriptionsApi['subscriptions'][number]>): SubscriptionsApi['subscriptions'][number] => ({
  id: 1, reference: 'SCH-00184', name: 'Green Valley School', payer: 'school', photo_url: '', plan: 'enterprise', billing: 'Annual',
  started_on: '2026-02-28', renews_on: '2027-02-28', ends_on: '', status: 'Active', failed_attempts: 0, cancel_reason: '',
  monthly_ugx: 1_350_000, amount_ugx: 16_200_000, ...over,
});

export const SUBSCRIPTIONS_API: SubscriptionsApi = {
  as_of: '2026-12-09',
  figures: {
    active: 4892, schools: 1898, learners: 2994, mrr_ugx: 468_750_000, arr_ugx: 5_625_000_000, renewals_due: 327, failed: 46, cancelled: 21,
    trials_ending: 58, last_month: { active: 4581, mrr_ugx: 432_426_199, arr_ugx: 5_165_289_256 },
  },
  plans: [
    { id: 'enterprise', payer: 'school', name: 'Maple Enterprise', monthly_ugx: 1_350_000, summary: 'Up to 2,000 learners', subscribers: 118 },
    { id: 'launch', payer: 'school', name: 'Maple Launch', monthly_ugx: 375_000, summary: 'Up to 300 learners', subscribers: 1284 },
    { id: 'basic', payer: 'learner', name: 'Basic', monthly_ugx: 60_000, summary: 'Individual learner plan', subscribers: 2610 },
    { id: 'pro', payer: 'learner', name: 'Pro Study Pass', monthly_ugx: 90_000, summary: 'Live classes + step-by-step solutions', subscribers: 384 },
  ],
  subscriptions: [
    sub({}),
    sub({ id: 2, reference: 'LRN-045772', name: 'Amina N.', payer: 'learner', photo_url: '/api/v1/site/assets/subscribers/lrn-045772.png', plan: 'pro', billing: 'Monthly', started_on: '2026-11-15', renews_on: '2026-12-15', monthly_ugx: 90_000, amount_ugx: 90_000 }),
    sub({ id: 3, reference: 'SCH-00157', name: 'Lakeview International', plan: 'launch', started_on: '2026-03-26', renews_on: '2026-12-23', status: 'Trial', monthly_ugx: 375_000, amount_ugx: 0 }),
    sub({ id: 4, reference: 'SCH-00211', name: 'Hope Primary School', plan: 'launch', billing: 'Termly', started_on: '2026-10-15', renews_on: '2026-12-26', status: 'Past Due', failed_attempts: 2, monthly_ugx: 375_000, amount_ugx: 1_500_000 }),
    sub({ id: 5, reference: 'LRN-045993', name: 'Brian O.', payer: 'learner', plan: 'pro', billing: 'Monthly', started_on: '2026-09-27', renews_on: '2026-12-28', ends_on: '2026-12-28', status: 'Cancelled', cancel_reason: 'Finished exam revision', monthly_ugx: 90_000, amount_ugx: 90_000 }),
  ],
  trend: [
    { period: '2026-11', mrr_ugx: 450_000_000, arr_ugx: 414_000_000 },
    { period: '2026-12', mrr_ugx: 468_800_000, arr_ugx: 430_000_000 },
  ],
  revenue: {
    month: { base: 468_750_000, upgrades: 24_000_000, downgrades: 6_250_000, cancellations: 10_500_000 },
    year: { base: 4_312_400_000, upgrades: 186_000_000, downgrades: 48_500_000, cancellations: 92_400_000 },
  },
  activity: [
    { kind: 'upgrade', note: 'Green Valley School upgraded to Premium', at: '2026-12-09T07:24:00Z' },
    { kind: 'created', note: 'New learner subscription: Amina N. (Pro)', at: '2026-12-09T06:12:00Z' },
    { kind: 'cancelled', note: 'Subscription cancelled: Brian O.', at: '2026-12-08T09:00:00Z' },
    { kind: 'reminder', note: 'Renewal reminder sent: Amina N.', at: '2026-12-01T09:00:00Z' },
  ],
};
