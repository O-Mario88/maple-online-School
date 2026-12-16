import type { components } from '@/lib/api/schema';

import { choosePassLabel, pricingFromApi } from './pricing';

type ApiPricing = components['schemas']['SitePricing'];

const BASE = 'http://localhost:8088';

const api: ApiPricing = {
  eyebrow: 'Pricing',
  title: 'Simple study passes for every',
  highlight: 'learner.',
  sub: 'Start free with sample lessons, then pick a pass.',
  photo_url: '/api/v1/site/assets/pricing/pricing-hero.jpg',
  points: [
    { icon: 'cap', title: 'Flexible & affordable', detail: 'Plans for every learner' },
    { icon: 'not-an-icon', title: 'Learn without limits', detail: 'Anytime, anywhere' },
  ],
  passes: { title: 'Study passes', sub: 'Cancel any time.' },
  plans: [
    { id: 'free', name: 'Free', monthly_minor: 0, currency: 'UGX', popular: false, blurb: 'Try Maple.', included: ['5 video lessons a month'], excluded: [] },
    { id: 'pro', name: 'Pro Study Pass', monthly_minor: 90000, currency: 'UGX', popular: true, blurb: 'Everything you need.', included: ['Live classes'], excluded: ['Private tutor'] },
  ],
  also: [
    { icon: 'building', title: 'For schools', text: 'Per-learner pricing.', href: '/schools', link: 'See school plans' },
    { icon: 'people', title: 'Family discount', text: '15% off.', href: null, link: null },
    { icon: 'live', title: 'Elsewhere', text: 'Not a Maple page.', href: 'https://example.com', link: 'Open' },
  ],
  questions: [{ question: 'Can I try before I pay?', answer: 'Yes.' }],
};

describe('pricingFromApi', () => {
  it('draws the hero with its picture served from the API', () => {
    const page = pricingFromApi(api, BASE);
    expect(page.title).toBe('Simple study passes for every');
    expect(page.highlight).toBe('learner.');
    expect(page.photo).toEqual({ uri: `${BASE}/api/v1/site/assets/pricing/pricing-hero.jpg` });
  });

  it('has no picture when Maple stored none', () => {
    expect(pricingFromApi({ ...api, photo_url: null }, BASE).photo).toBeNull();
  });

  it('keeps known icons and falls back for ones the app does not draw', () => {
    const page = pricingFromApi(api, BASE);
    expect(page.points.map((p) => p.icon)).toEqual(['cap', 'check']);
  });

  it('lists the free card, then each pass with its monthly price and what it includes and leaves out', () => {
    const page = pricingFromApi(api, BASE);
    expect(page.plans.map((p) => [p.id, p.monthly, p.popular])).toEqual([
      ['free', 0, false],
      ['pro', 90000, true],
    ]);
    expect(page.plans[1].included).toEqual(['Live classes']);
    expect(page.plans[1].excluded).toEqual(['Private tutor']);
  });

  it('only lets a card open a Maple page', () => {
    const [schools, family, elsewhere] = pricingFromApi(api, BASE).also;
    expect([schools.href, schools.link]).toEqual(['/schools', 'See school plans']);
    expect([family.href, family.link]).toEqual([null, null]);
    expect([elsewhere.href, elsewhere.link]).toEqual([null, null]);
  });

  it('keeps the questions about paying in order', () => {
    expect(pricingFromApi(api, BASE).questions).toEqual([{ question: 'Can I try before I pay?', answer: 'Yes.' }]);
  });
});

describe('choosePassLabel', () => {
  it('starts free on the free card and chooses the pass on the others', () => {
    expect(choosePassLabel({ id: 'free', name: 'Free' })).toBe('Start Free');
    expect(choosePassLabel({ id: 'pro', name: 'Pro Study Pass' })).toBe('Choose Pro Study Pass');
  });
});
