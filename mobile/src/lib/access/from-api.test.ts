import { Maple } from '@/constants/maple';

import { accessFromApi } from './from-api';

const plan = (over: Record<string, unknown> = {}) => ({
  id: 'pro',
  payer: 'learner' as const,
  name: 'Pro Study Pass',
  short: '',
  tier: 'pro' as const,
  monthly_minor: 90000,
  currency: 'UGX',
  blurb: 'Live classes and assignments.',
  features: ['Everything in Basic'],
  icon: 'cap',
  tint: 'warning',
  popular: true,
  ...over,
});

describe('access from the API', () => {
  it('reads a free month as the sample pages do', () => {
    const { access } = accessFromApi({ payer: 'learner', phase: 'trial', trial_start: '2026-10-20', trial_ends: '2026-11-20', days_left: 13, plans: [] });
    expect(access).toEqual({ phase: 'trial', trialEnds: '2026-11-20', daysLeft: 13 });
  });

  it('keeps the tier of a paid plan', () => {
    const { access } = accessFromApi({ payer: 'learner', phase: 'paid', trial_start: '2026-09-01', trial_ends: '2026-10-01', days_left: 0, tier: 'premium', plans: [] });
    expect(access).toEqual({ phase: 'paid', trialEnds: '2026-10-01', daysLeft: 0, tier: 'premium' });
  });

  it('turns each plan into the plan cards the pricing pages draw, colour by palette name', () => {
    const { plans } = accessFromApi({ payer: 'learner', phase: 'trial', trial_start: '2026-10-20', trial_ends: '2026-11-20', days_left: 13, plans: [plan(), plan({ id: 'basic', tier: 'basic', tint: 'unknown', short: 'Basic', popular: false })] });
    expect(plans[0]).toEqual({ id: 'pro', tier: 'pro', name: 'Pro Study Pass', monthly: 90000, blurb: 'Live classes and assignments.', icon: 'cap', tint: Maple.warning, features: ['Everything in Basic'], popular: true });
    expect(plans[1]).toMatchObject({ id: 'basic', short: 'Basic', tint: Maple.blue });
    expect(plans[1].popular).toBeUndefined();
  });

  it('a plan with no tier opens no tier (a teacher or school plan)', () => {
    const { plans } = accessFromApi({ payer: 'school', phase: 'trial', trial_start: '2026-10-14', trial_ends: '2026-11-14', days_left: 7, plans: [plan({ id: 'school-standard', payer: 'school', tier: null })] });
    expect(plans[0].tier).toBeUndefined();
  });
});
