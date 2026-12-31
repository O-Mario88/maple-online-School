import { iconArt } from '@/components/picture';
import { receiptText } from '@/lib/billing';

import { billingFromApi, type BillingInput } from './billing-from-api';

const pic = (name: string) => `/api/v1/site/assets/billing/${name}.png`;

const input: BillingInput = {
  apiBase: 'http://localhost:8080',
  learner: 'Daniel Okello',
  now: new Date('2026-10-31T09:00:00+03:00'),
  site: {
    plans: [
      { id: 'basic', tier: 'basic', name: 'Basic', title: 'Maple Basic', monthly_ugx: 60000, popular: false, blurb: 'Recorded lessons.', long: 'Recorded lessons and more.',
        icon_url: pic('basic'), features: [{ label: 'Recorded lessons', on: true }, { label: 'Live classes', on: false }], included: ['Recorded lessons'] },
      { id: 'pro', tier: 'pro', name: 'Pro Study Pass', title: 'Maple Pro Study Pass', monthly_ugx: 90000, popular: true, blurb: 'Live classes.', long: 'Everything in Basic.',
        icon_url: pic('pro'), features: [{ label: 'Live classes', on: true }], included: ['All core subjects', 'Live classes'] },
    ],
    packs: [20000, 50000, 100000],
    icons: { trophy: pic('trophy'), wallet: pic('wallet'), bolt: pic('bolt'), gift: pic('gift'), credits: pic('credits'), pass: pic('pass'), bootcamp: pic('bootcamp') },
    logos: { card: pic('visa'), mtn: pic('mtn'), airtel: pic('airtel') },
  },
  access: { payer: 'learner', phase: 'paid', trial_start: '2026-08-01', trial_ends: '2026-08-31', days_left: 0, tier: 'pro', paid_until: '2026-11-15',
    plan: 'pro', billing: 'Monthly', renews_on: '2026-11-15', auto_renew: true, plans: [] },
  credits: { balance_ugx: 75000, pending_ugx: 0, topped_up_30_days_ugx: 0, balance_cap_ugx: 500000, topup_cap_30_days_ugx: 1000000, topups: [] },
  methods: [
    { id: '7', kind: 'mtn', label: 'MTN Mobile Money', sub: '+256 772 123 456', phone: '+256772123456', primary: true },
    { id: '9', kind: 'card', label: 'Visa ending 4242', sub: 'Expires 08/2028', phone: '', primary: false },
  ],
  purchases: [
    { id: 'topup:3', kind: 'credits', title: 'Study Credits top-up', amount_ugx: 50000, currency: 'UGX', amount: 50000, date: '2026-10-10', method: 'MTN Mobile Money', status: 'Successful' },
    { id: 'credits:4', kind: 'bootcamp', title: 'Live Bootcamp – Science', amount_ugx: 25000, currency: 'UGX', amount: 25000, date: '2026-09-15', method: 'Study Credits', status: 'Successful' },
    { id: 'payment:5', kind: 'pass', title: 'Basic (Termly)', amount_ugx: 216000, currency: 'KES', amount: 7517, date: '2026-08-31', method: 'M-Pesa', status: 'Successful' },
  ],
};

describe('billingFromApi', () => {
  test('draws the design from the learner records and the page words', () => {
    const hub = billingFromApi(input);
    expect(hub.learner).toBe('Daniel');
    expect(hub.today).toBe('31 Oct 2026');
    expect(hub.current).toEqual({ plan: 'pro', standing: 'paid', cycle: 'monthly', renews: '15 Nov 2026', autoRenew: true, next: null });
    expect(hub.plans.map((p) => [p.id, p.name, p.title, p.monthly, p.popular])).toEqual([
      ['basic', 'Basic', 'Maple Basic', 60000, false],
      ['pro', 'Pro Study Pass', 'Maple Pro Study Pass', 90000, true],
    ]);
    // The design draws its icons as tiles, not the reference's crops.
    expect(hub.plans.map((p) => p.icon)).toEqual([iconArt('book', 'slate'), iconArt('bolt', 'blue')]);
    expect(hub.plans[0].features[1]).toEqual({ label: 'Live classes', on: false });
    expect(hub.included).toEqual(['All core subjects', 'Live classes']);
    expect(hub.credits).toEqual({ balance: 75000, cap: 500000, packs: [{ amount: 20000 }, { amount: 50000 }, { amount: 100000 }] });
    expect(hub.icons.credits).toEqual(iconArt('clock', 'teal'));
    expect(hub.icons.gift).toEqual(iconArt('gift', 'green'));
  });

  test('lists the saved methods with their logos and the purchases with their icons', () => {
    const hub = billingFromApi(input);
    expect(hub.methods.map((m) => [m.id, m.kind, m.label, m.sub, m.primary])).toEqual([
      ['7', 'mtn', 'MTN Mobile Money', '+256 772 123 456', true],
      ['9', 'card', 'Visa ending 4242', 'Expires 08/2028', false],
    ]);
    expect(hub.methods[1].logo).toEqual({ uri: `http://localhost:8080${pic('visa')}` });
    expect(hub.purchases.map((p) => [p.id, p.title, p.amount, p.date, p.method])).toEqual([
      ['topup:3', 'Study Credits top-up', 50000, '10 Oct 2026', 'MTN Mobile Money'],
      ['credits:4', 'Live Bootcamp – Science', 25000, '15 Sep 2026', 'Study Credits'],
      ['payment:5', 'Basic (Termly)', 7517, '31 Aug 2026', 'M-Pesa'],
    ]);
    expect(hub.purchases.slice(0, 2).map((p) => p.icon)).toEqual([iconArt('clock', 'teal'), iconArt('flask', 'teal')]);
    // A parent in Kenya paid Kenyan shillings, so the receipt says so.
    expect(receiptText(hub.purchases[2], 'Daniel')).toContain('KES 7,517');
    expect(receiptText(hub.purchases[0], 'Daniel')).toContain('UGX 50,000');
  });

  test('reads the billing cycle and a cancelled plan', () => {
    const termly = billingFromApi({ ...input, access: { ...input.access, billing: 'Termly', auto_renew: false } });
    expect(termly.current.cycle).toBe('term');
    expect(termly.current.autoRenew).toBe(false);
    expect(billingFromApi({ ...input, access: { ...input.access, billing: 'Annual' } }).current.cycle).toBe('annual');
  });

  test('shows a cheaper pass waiting for the renewal date', () => {
    expect(billingFromApi(input).current.next).toBeNull();
    const next = billingFromApi({ ...input, access: { ...input.access, next_plan: 'basic', next_billing: 'Termly' } });
    expect(next.current.next).toEqual({ plan: 'basic', cycle: 'term' });
  });

  // Fault A60: an ended free month was shown as the Pro pass, active until a past day.
  test('an ended free month is no pass, and a free month opens the top plan', () => {
    const month = { payer: 'learner' as const, trial_start: '2026-10-01', trial_ends: '2026-11-01', days_left: 0, plans: [] } satisfies Partial<BillingInput['access']>;
    const ended = billingFromApi({ ...input, access: { ...month, phase: 'locked' } });
    expect(ended.current).toMatchObject({ plan: '', standing: 'ended', renews: '1 Nov 2026', next: null });
    expect(ended.included).toEqual([]);
    const trial = billingFromApi({ ...input, access: { ...month, phase: 'trial', days_left: 3 } });
    expect(trial.current).toMatchObject({ plan: '', standing: 'trial' });
    expect(trial.included).toEqual(['All core subjects', 'Live classes']);
  });

  test('a pass whose days have ended keeps its name and the day it ended', () => {
    const lapsed = billingFromApi({ ...input, access: { ...input.access, phase: 'locked', paid_until: undefined, next_plan: 'basic', next_billing: 'Monthly' } });
    expect(lapsed.current).toMatchObject({ plan: 'pro', standing: 'ended', renews: '15 Nov 2026', next: null });
  });
});
