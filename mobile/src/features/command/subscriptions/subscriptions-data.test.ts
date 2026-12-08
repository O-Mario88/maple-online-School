/** Maple Command's subscriptions from the API: the headline counts, each plan and who pays, and each payer's standing. */
import { subscriptionsFromApi, type SubscriptionsApi } from './subscriptions-data';

const API: SubscriptionsApi = {
  today: '2026-12-08',
  counts: { trial: 12, paid: 3, locked: 2 },
  subscriptions: [
    { id: 1, payer: 'learner', name: 'Daniel Okello', plan: 'Pro Study Pass', phase: 'paid', trial_ends: '2026-10-01', paid_until: '2026-12-28' },
    { id: 2, payer: 'school', name: 'Kampala Hill School', plan: '', phase: 'trial', trial_ends: '2027-01-05', paid_until: '' },
    { id: 3, payer: 'teacher', name: 'Grace Namuli', plan: '', phase: 'locked', trial_ends: '2026-11-03', paid_until: '' },
  ],
  plans: [
    { id: 'learner-pro', payer: 'learner', name: 'Pro Study Pass', tier: 'pro', monthly_minor: 90_000, currency: 'UGX', active: true, paying: 3 },
    { id: 'school-standard', payer: 'school', name: 'School Standard', tier: null, monthly_minor: 3_000, currency: 'UGX', active: true, paying: 0 },
    { id: 'old', payer: 'teacher', name: 'Teacher Legacy', tier: null, monthly_minor: 20_000, currency: 'UGX', active: false, paying: 0 },
  ],
};

describe('subscriptions from the API', () => {
  it('counts payers by standing and the plans on sale', () => {
    expect(subscriptionsFromApi(API).kpis.map((k) => [k.label, k.value])).toEqual([
      ['Paying', '3'],
      ['In Their Free Month', '12'],
      ['Free Month Ended', '2'],
      ['Plans on Sale', '2'],
    ]);
  });

  it('prices each plan in shillings, a school’s per learner, and says how many pay for it', () => {
    const [pro, school, old] = subscriptionsFromApi(API).plans;
    expect(pro).toEqual({ key: 'learner-pro', name: 'Pro Study Pass', payer: 'Learners', price: 'UGX 90,000 a month', paying: '3', onSale: true });
    expect(school.price).toBe('UGX 3,000 a learner a month');
    expect(old.onSale).toBe(false);
  });

  it('gives each payer their plan and standing, with the day that matters', () => {
    const [paid, trial, locked] = subscriptionsFromApi(API).subscriptions;
    expect(paid).toEqual({ key: '1', name: 'Daniel Okello', payer: 'Learner', plan: 'Pro Study Pass', status: 'Paid', tone: 'green', when: 'Paid until 28 Dec 2026' });
    expect(trial).toMatchObject({ payer: 'School', plan: 'No plan yet', status: 'Free month', tone: 'blue', when: 'Free month ends 5 Jan 2027' });
    expect(locked).toMatchObject({ payer: 'Teacher', status: 'Free month ended', tone: 'red', when: 'Free month ended 3 Nov 2026' });
  });
});
