import type { components } from '@/lib/api/schema';

import { BUILT_IN_TEACHERS, teachersFromApi } from './teachers';

type ApiTeachers = components['schemas']['SiteTeachers'];

const BASE = 'http://localhost:8088';
const served = (href: string) => href !== '/unbuilt';

const api: ApiTeachers = {
  eyebrow: 'For Teachers',
  headline: { lead: 'Teach live, sell subjects', pre: 'and ', accent: 'get paid on Maple' },
  sub: 'Turn your teaching expertise into real impact.',
  photo_url: '/api/v1/site/assets/teachers/teachers-hero.png',
  highlights: ['Reach global learners', 'Flexible teaching'],
  cta: { label: 'Apply to Teach', href: '/sign-up' },
  second: { label: 'Watch How It Works', href: '/unbuilt' },
  features: [
    { icon: 'building', title: 'Your Storefront', body: 'Showcase your expertise' },
    { icon: 'not-an-icon', title: 'Grow Your Brand', body: 'Build a global learner base' },
  ],
  why: { title: 'Why teach on Maple?', items: [{ icon: 'target', title: 'Bigger Reach', body: 'Uganda and beyond.' }] },
  steps: { title: 'How to get started', items: [{ icon: 'userPlus', title: 'Apply', body: 'Tell us about your expertise.' }] },
  testimonial: { quote: 'Maple has given me a global classroom.', name: 'Mr. Patrick M.', role: 'Mathematics Teacher', photo_url: '/api/v1/site/assets/teachers/teachers-patrick.png', verified: true },
  join: { title: 'Join a global community of teachers', body: 'Educators together.', cta: { label: 'Apply to Teach Today', href: '/sign-up' } },
};

describe('teachersFromApi', () => {
  it('draws the hero with its photo served from the API', () => {
    const page = teachersFromApi(api, BASE, served);
    expect(page.headline).toEqual({ lead: 'Teach live, sell subjects', pre: 'and ', accent: 'get paid on Maple' });
    expect(page.photo).toEqual({ uri: `${BASE}/api/v1/site/assets/teachers/teachers-hero.png` });
    expect(page.highlights).toEqual(['Reach global learners', 'Flexible teaching']);
    expect(page.cta).toEqual({ label: 'Apply to Teach', href: '/sign-up' });
  });

  it('drops a button whose page is not built', () => {
    expect(teachersFromApi(api, BASE, served).second).toBeNull();
  });

  it('keeps known icons and falls back for unknown ones', () => {
    const page = teachersFromApi(api, BASE, served);
    expect(page.features.map((f) => f.icon)).toEqual(['building', 'check']);
    expect(page.why.items[0].icon).toBe('target');
    expect(page.steps.items[0].icon).toBe('userPlus');
  });

  it("keeps a teacher's words with their photo, or none when Maple stored none", () => {
    const page = teachersFromApi(api, BASE, served);
    expect(page.testimonial).toEqual({
      quote: 'Maple has given me a global classroom.',
      name: 'Mr. Patrick M.',
      role: 'Mathematics Teacher',
      photo: { uri: `${BASE}/api/v1/site/assets/teachers/teachers-patrick.png` },
      verified: true,
    });
    expect(teachersFromApi({ ...api, testimonial: null }, BASE, served).testimonial).toBeNull();
  });
});

describe('BUILT_IN_TEACHERS', () => {
  it("claims no teacher's words, earnings or video", () => {
    expect(BUILT_IN_TEACHERS.testimonial).toBeNull();
    expect(BUILT_IN_TEACHERS.photo).toBeNull();
    expect(BUILT_IN_TEACHERS.second).toBeNull();
    expect(JSON.stringify(BUILT_IN_TEACHERS)).not.toMatch(/UGX|\bearn|payout|video/i);
  });
});
