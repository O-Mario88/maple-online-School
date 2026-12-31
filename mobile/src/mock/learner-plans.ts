/**
 * Learners' own Maple plans as the sample schools see them: what each plan costs a parent, and the new school's six
 * learners before anybody has been asked to pay (School Onboarding, step 5).
 */
import type { LearnerPlan, LearnerPlans } from '@/lib/school/learner-plans';

import { plans } from './access';

const CYCLES = [
  { billing: 'Monthly', months: 1, off: 0 },
  { billing: 'Termly', months: 4, off: 10 },
  { billing: 'Annual', months: 12, off: 20 },
] as const;

/** Each learner plan on sale, with the price of a month, a term and a year. */
export const parentPlanPrices: LearnerPlans['plans'] = plans.learner.map((p) => ({
  id: p.id,
  name: p.name,
  prices: CYCLES.map((c) => ({ ...c, amount: (p.monthly * c.months * (100 - c.off)) / 100 })),
}));

const learner = (id: number, name: string, phone: string, network: string): LearnerPlan => ({
  id,
  name,
  class: 'P6',
  phone,
  network,
  status: phone ? 'not_asked' : 'no_phone',
  reason: '',
  paid_until: null,
  plan: null,
  billing: null,
  amount: null,
  can_ask: phone !== '',
});

export const newSchoolLearnerPlans: LearnerPlans = {
  currency: 'UGX',
  closed: '',
  plans: parentPlanPrices,
  learners: [
    learner(1, 'Doreen Ayo', '+256772410226', 'MTN'),
    learner(2, 'Elvis Kintu', '+256701553904', 'Airtel'),
    learner(3, 'Fiona Nakku', '+256782118670', 'MTN'),
    learner(4, 'Hassan Wafula', '', ''),
    learner(5, 'Lydia Achan', '+256756902341', 'Airtel'),
    learner(6, 'Peter Mugabi', '+256777640185', 'MTN'),
  ],
};
