import { type ApiBillingHub, billingHubFromApi } from './billingApi';

const SAMPLE_API: ApiBillingHub = {
  learner: 'Daniel',
  today: '14 Dec 2026',
  sandbox: true,
  current: { plan: 'pro', cycle: 'monthly', renews: '15 Jan 2027', auto_renew: true },
  pending: { plan: 'basic', cycle: 'monthly' },
  plans: [
    {
      id: 'basic',
      name: 'Basic',
      title: 'Maple Basic',
      monthly: 60000,
      blurb: 'Recorded lessons, past papers and digital library.',
      long: 'Recorded lessons, past papers, the digital library and flashcards, with no ads.',
      popular: false,
      features: [{ label: 'Recorded lessons', on: true }],
    },
    {
      id: 'pro',
      name: 'Pro Study Pass',
      title: 'Maple Pro Study Pass',
      monthly: 90000,
      blurb: 'Live classes, assignments and step-by-step past paper solutions.',
      long: 'Everything in Basic, plus live classes and assignments.',
      popular: true,
      features: [{ label: 'Live classes', on: true }],
    },
    {
      id: 'premium',
      name: 'Premium + Tutoring',
      title: 'Maple Premium + Tutoring',
      monthly: 150000,
      blurb: 'Everything in Pro, plus a private tutor.',
      long: 'Everything in Pro, plus private tutoring.',
      popular: false,
      features: [{ label: 'Private tutor', on: true }],
    },
  ],
  included: ['All core subjects', 'Live classes'],
  credits: {
    balance: 15,
    used_this_month: 10,
    packs: [
      { credits: 5, price: 25000 },
      { credits: 10, price: 45000 },
      { credits: 20, price: 80000 },
    ],
    auto: { on: false, below: 3, add: 10 },
  },
  methods: [
    { id: 'visa', kind: 'card', label: 'Visa ending 4242', sub: 'Expires 08/2028', primary: true },
    { id: 'mtn', kind: 'mtn', label: 'MTN Mobile Money', sub: '+256 772 123 456', primary: false },
  ],
  purchases: [
    { id: 'r-1042', title: 'Pro Study Pass (Monthly)', category: 'pass', amount: 90000, date: '15 Oct 2026', method: 'Visa ending 4242', icon_key: 'buy-pass' },
  ],
  spend_bars: [
    { label: 'Sep', pass: 90000, credits: 25000 },
    { label: 'Oct', pass: 90000, credits: 45000 },
  ],
  referral: { reward: 10000, code: 'DANIEL-10K' },
};

describe('billingHubFromApi', () => {
  it('maps the Go API response onto the approved BillingHub shape without mock data', () => {
    const out = billingHubFromApi(SAMPLE_API);
    expect(out.hub.learner).toBe('Daniel');
    expect(out.hub.current).toEqual({ plan: 'pro', cycle: 'monthly', renews: '15 Jan 2027', autoRenew: true });
    expect(out.pending).toEqual({ plan: 'basic', cycle: 'monthly' });
    expect(out.sandbox).toBe(true);
    expect(out.hub.plans).toHaveLength(3);
    expect(out.hub.plans[1].icon).toBeTruthy();
    expect(out.hub.methods[0].logo).toBeTruthy();
    expect(out.hub.purchases[0].icon).toBeTruthy();
    expect(out.hub.credits.usedThisMonth).toBe(10);
    expect(out.spendBars).toEqual([
      { label: 'Sep', pass: 90000, credits: 25000 },
      { label: 'Oct', pass: 90000, credits: 45000 },
    ]);
  });
});
