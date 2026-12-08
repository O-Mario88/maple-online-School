/**
 * The schools' plans and pricing page on the API (GET /api/v1/site/schools/pricing/): each published
 * plan with its price per term and allowances, the cards' words, the comparison in the plans' order, and
 * the pictures Maple stored, drawn by the same design the sample build draws.
 */
import type { components } from '@/lib/api/schema';

import { schoolsPricingFromApi } from './schools-pricing';

type Api = components['schemas']['SiteSchoolsPricing'];

const plan = (id: string, name: string, priceMinor: number, lead: string | null): Api['plans'][number] => ({
  plan_id: id,
  version: '2026-11',
  name,
  price_minor: priceMinor,
  currency: 'UGX',
  learners: 700,
  live_sessions: 100,
  storage_gb: 300,
  streaming_gb: 200,
  effective: '2026-11-01',
  icon: id === 'growth' ? 'chart' : 'no-such-icon',
  tagline: `${name} tagline`,
  lead,
  features: ['Priority support'],
  cta: `Get ${name}`,
  popular: id === 'growth',
});

const api: Api = {
  eyebrow: 'For Educational Institutions',
  title: 'One Platform.',
  sub: 'Teach and grow.',
  hero_url: '/api/v1/site/assets/schools-pricing/hero.jpg',
  campus_url: null,
  trust: [{ icon: 'shield', label: 'Verified & Secure' }],
  advantage: [{ icon: 'screen', title: 'A complete digital school', sub: 'Classrooms.' }],
  pillars: [{ icon: 'cap', label: 'Teaching & Learning' }],
  one_of: ['One school environment'],
  network: ['Verified school profile'],
  steps: [{ title: 'Choose a plan', sub: 'Nothing is charged yet.' }],
  faqs: [{ q: 'Own logo?', a: 'Yes.' }],
  plans: [plan('launch', 'Maple Launch', 150_000_000, null), plan('growth', 'Maple Growth', 350_000_000, 'Everything in Launch, plus:'), plan('district', 'Maple District', 1, null)],
  comparison: [
    {
      title: 'Live Classes',
      rows: [
        { feature: 'Live classes', cells: [{ included: true, text: 'Starter' }, { included: true, text: 'Expanded' }, { included: true, text: 'All' }] },
        { feature: 'Multi-campus', cells: [{ included: false, text: null }, { included: true, text: null }, { included: true, text: null }] },
      ],
    },
  ],
};

describe('the schools’ plans and pricing page on the API', () => {
  const d = schoolsPricingFromApi(api, 'https://api.example.test');

  it('carries each plan Maple sells schools, its price per term in shillings and its allowances', () => {
    expect(d.planVersions.map((p) => p.planId)).toEqual(['launch', 'growth']);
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

  it('describes each plan by its card, with a plain icon for one the app doesn’t draw', () => {
    expect(d.planCards[1]).toMatchObject({ planId: 'growth', icon: 'chart', lead: 'Everything in Launch, plus:', cta: 'Get Maple Growth', popular: true });
    expect(d.planCards[0].icon).toBe('layers');
    expect(d.planCards[0].lead).toBeUndefined();
  });

  it('compares the plans it carries, in their order, leaving out a plan it doesn’t know', () => {
    expect(d.comparison[0].rows).toEqual([
      ['Live classes', 'Starter', 'Expanded'],
      ['Multi-campus', false, true],
    ]);
  });

  it('draws the pictures Maple stored, and none it didn’t', () => {
    expect(d.institutionPricing.hero).toEqual({ uri: 'https://api.example.test/api/v1/site/assets/schools-pricing/hero.jpg' });
    expect(d.institutionPricing.campus).toBeNull();
    expect(d.institutionPricing.oneOf).toEqual(['One school environment']);
    expect(d.institutionPricing.faqs).toEqual([{ q: 'Own logo?', a: 'Yes.' }]);
  });
});
