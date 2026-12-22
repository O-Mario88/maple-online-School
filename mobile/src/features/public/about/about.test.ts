import type { components } from '@/lib/api/schema';

import { aboutFromApi, BUILT_IN_ABOUT } from './about';

type ApiAbout = components['schemas']['SiteAbout'];

const BASE = 'http://localhost:8088';
const served = (href: string) => href !== '/unbuilt';

const api: ApiAbout = {
  eyebrow: 'About Maple Online School',
  headline: { lead: 'Quality education.', pre: 'Real progress. ', accent: 'A brighter future.' },
  sub: 'Great teachers and exam-ready lessons.',
  photo_url: '/api/v1/site/assets/about/about-hero.png',
  cta: { label: 'Start Free Trial', href: '/sign-up' },
  second: { label: 'Contact Sales', href: '/unbuilt' },
  stats: [
    { metric: 'learners', value: 52340, label: 'Learners', icon: 'cap', color: '' },
    { metric: 'countries', value: 12, label: 'Countries', icon: 'not-an-icon', color: '' },
  ],
  mission: { title: 'Our Mission', body: 'Exam-ready learning.' },
  vision: { title: 'Our Vision', body: 'Every learner succeeds.' },
  values: { title: 'Our Values', items: [{ label: 'Learner First', icon: 'people' }] },
  impact: { eyebrow: 'Our Impact & Reach', title: 'Expanding access', body: 'Across Africa.', map_url: '/api/v1/site/assets/about/about-globe.png', link: { label: 'View Our Global Reach', href: '/unbuilt' } },
  why: { eyebrow: 'Why Maple Online School', cards: [{ icon: 'screen', title: 'Flexible & Accessible', body: 'Learn anytime.' }] },
  partners: {
    title: 'Trusted by leading education partners',
    items: [
      { name: 'UNEB', detail: 'Uganda National Examinations Board', logo_url: '/api/v1/site/assets/about/about-partner-uneb.png', wordmark: false },
      { name: 'A board', detail: 'Somewhere', logo_url: null, wordmark: false },
    ],
    link: null,
  },
  join: { title: 'Join a growing learning community', body: 'Be part of it.', cta: { label: 'Get Started Today', href: '/sign-up' } },
};

describe('aboutFromApi', () => {
  it('draws the hero with its photo served from the API', () => {
    const page = aboutFromApi(api, BASE, served);
    expect(page.headline).toEqual({ lead: 'Quality education.', pre: 'Real progress. ', accent: 'A brighter future.' });
    expect(page.photo).toEqual({ uri: `${BASE}/api/v1/site/assets/about/about-hero.png` });
    expect(aboutFromApi({ ...api, photo_url: null }, BASE, served).photo).toBeNull();
  });

  it('writes the counted figures the way the design writes them, with known icons', () => {
    const page = aboutFromApi(api, BASE, served);
    expect(page.stats).toEqual([
      { metric: 'learners', value: '52,000+', label: 'Learners', icon: 'cap' },
      { metric: 'countries', value: '12', label: 'Countries', icon: 'globe' },
    ]);
  });

  it('keeps a button only when the page it opens is built', () => {
    const page = aboutFromApi(api, BASE, served);
    expect(page.cta).toEqual({ label: 'Start Free Trial', href: '/sign-up' });
    expect(page.second).toBeNull();
    expect(page.impact?.link).toBeNull();
    expect(page.join.cta).toEqual({ label: 'Get Started Today', href: '/sign-up' });
  });

  it('serves the map and partner logos from the API', () => {
    const page = aboutFromApi(api, BASE, served);
    expect(page.impact?.map).toEqual({ uri: `${BASE}/api/v1/site/assets/about/about-globe.png` });
    expect(page.partners.items.map((p) => p.logo)).toEqual([{ uri: `${BASE}/api/v1/site/assets/about/about-partner-uneb.png` }, null]);
  });

  it('has no reach panel when Maple wrote none', () => {
    const page = aboutFromApi({ ...api, impact: { eyebrow: '', title: '', body: '', map_url: null, link: null } }, BASE, served);
    expect(page.impact).toBeNull();
  });
});

describe('BUILT_IN_ABOUT', () => {
  it('claims no figures, partners or reach until Maple stores its page', () => {
    expect(BUILT_IN_ABOUT.stats).toEqual([]);
    expect(BUILT_IN_ABOUT.partners.items).toEqual([]);
    expect(BUILT_IN_ABOUT.impact).toBeNull();
    expect(BUILT_IN_ABOUT.photo).toBeNull();
    expect(BUILT_IN_ABOUT.cta?.href).toBe('/sign-up');
  });
});
