import type { components } from '@/lib/api/schema';
import { subscription as sample } from '@/mock/institution-plans';

import { subscriptionFromApi, termLabel } from './subscription-data';

type ApiPage = components['schemas']['SchoolSubscriptionPage'];

const plan = (id: string, name: string, price: number, learners: number) => ({
  plan_id: id,
  version: '2026-11',
  name,
  price_ugx: price,
  learners,
  allowances: { live_sessions: 100, storage_gb: 300, streaming_gb: 200 },
  effective: '2026-11-01',
  highlights: [],
});

const page: ApiPage = {
  school: 'Kampala Hill School',
  status: 'Active',
  contract: { plan_id: 'growth', version: '2026-11' },
  plans: [plan('launch', 'Maple Launch', 1_500_000, 300), plan('growth', 'Maple Growth', 3_500_000, 700), plan('school-plus', 'School Plus', 20_000, 50)],
  term: { label: 'Term 3 2026', start: '2026-10-15', end: '2027-01-13' },
  renewal: '2027-01-13',
  learners: { licensed: 486, archived: 17, duplicates: 9, teachers: 42, parents: 610 },
  usage: { live_sessions: 42, storage_gb: 128, streaming_gb: 96 },
  invoices: [{ number: 'INV-20260825-312', period: 'Term 3 2026', amount_ugx: 3_500_000, balance_ugx: 0, status: 'Paid', issued_on: '2026-08-25', due_on: '2026-09-08' }],
  upcoming: { number: '', period: 'Term 1 2027', amount_ugx: 3_500_000, due: '2027-01-13', payable: false },
  billing: { contact: 'Mr. James Kato', email: 'accounts@riverside.example', cycle: 'Termly', method: 'Bank transfer', tin: '1000-2345-67' },
  pending: { plan_id: 'launch', at: '2027-01-13' },
  can_change: true,
  can_bill: true,
};

describe('subscriptionFromApi', () => {
  it('draws the API page in the design’s shape', () => {
    const d = subscriptionFromApi(page);
    expect(d).not.toBeNull();
    const s = d!.subscription;
    expect(s.contract).toEqual({ planId: 'growth', version: '2026-11' });
    expect(s.term).toEqual({ label: 'Term 3, 2026', start: '2026-10-15', end: '2027-01-13' });
    expect(s.invoices).toEqual([{ id: 'INV-20260825-312', period: 'Term 3, 2026', amountUGX: 3_500_000, status: 'Paid', issued: '2026-08-25' }]);
    expect(s.upcoming).toEqual({ period: 'Term 1, 2027', amountUGX: 3_500_000, due: '2027-01-13', number: '', payable: false });
    expect(s.usage).toEqual({ liveSessions: 42, storageGB: 128, streamingGB: 96 });
    expect(s.pending).toEqual({ planId: 'launch', at: '2027-01-13' });
    expect(s.billing.method).toBe('Bank transfer');
  });

  it('keeps only Maple’s school plans, in the design’s plan versions', () => {
    const d = subscriptionFromApi(page)!;
    expect(d.planVersions.map((v) => v.planId)).toEqual(['launch', 'growth']);
    expect(d.planVersions[1]).toEqual({
      planId: 'growth',
      version: '2026-11',
      name: 'Maple Growth',
      priceUGX: 3_500_000,
      learners: 700,
      allowances: { liveSessions: 100, storageGB: 300, streamingGB: 200 },
      effective: '2026-11-01',
    });
  });

  it('has nothing to draw for a school without a plan', () => {
    expect(subscriptionFromApi({ ...page, contract: null })).toBeNull();
  });

  it('matches the sample’s shape for the seeded school', () => {
    const d = subscriptionFromApi({ ...page, pending: null })!;
    expect(d.subscription.learners).toEqual(sample.learners);
    expect(d.subscription.usage).toEqual(sample.usage);
    expect(d.subscription.billing).toEqual(sample.billing);
    expect(d.subscription.pending).toBeNull();
  });
});

describe('termLabel', () => {
  it('writes a term as the design does', () => {
    expect(termLabel('Term 1 2027')).toBe('Term 1, 2027');
    expect(termLabel('Term 3, 2026')).toBe('Term 3, 2026');
    expect(termLabel('Michaelmas')).toBe('Michaelmas');
  });
});
