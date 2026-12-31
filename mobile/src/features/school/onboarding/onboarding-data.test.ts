import type { components } from '@/lib/api/schema';

import { firstOpen, onboardingFromApi, profileBody, stepsDone } from './onboarding-data';
import { CURRICULUM_FLAGS, IMPORT_TABS, ONBOARDING_NAV, ONBOARDING_STEPS } from './onboarding-words';

type Page = components['schemas']['SchoolOnboardingPage'];

const page: Page = {
  school: { id: 7, name: 'Green Valley Primary School' },
  can_create: false,
  steps: { profile: true, curriculum: false, import: true, plan: false, learners: false },
  profile: {
    name: 'Green Valley Primary School',
    type: 'Primary School',
    country: 'Uganda',
    city: 'Kampala',
    address: '123 Acacia Road, Kampala',
    motto: 'Learning Today, Leading Tomorrow',
    website: 'https://www.greenvalley.edu.ug',
    exam_centre_number: 'P0417',
    primary: '#223A58',
    secondary: '#D97706',
    logo_url: '/api/v1/media/abc/?exp=1&sig=x',
    banner_url: null,
  },
  options: { types: ['Primary School', 'Nursery School'], countries: ['Uganda', 'Ghana'] },
  curricula: [
    { key: 'uneb', name: 'Uganda CBC', body: 'Uganda competency-based curriculum', ready: true },
    { key: 'custom', name: 'Custom', body: 'Create your own', ready: false },
  ],
  curriculum: 'uneb',
  plans: [{ key: 'growth', name: 'Maple Growth', body: 'More capacity.', price_ugx: 3500000, learners: 700, recommended: true, features: ['One', 'Two'] }],
  plan: null,
  imported: { students: 0, teachers: 1, classes: 0 },
  class_columns: ['Class Name', 'Level', 'Class Teacher Email'],
};

const me = { name: 'Admin User', role: 'School Administrator', initial: 'A', notifications: 3 };

describe('the onboarding page from the API', () => {
  it('draws the school, its pictures, the templates with their flags and the plans in the design’s shape', () => {
    const o = onboardingFromApi(page, 'http://api.test', me);
    expect(o.me).toEqual(me);
    expect(o.nav).toBe(ONBOARDING_NAV);
    expect(o.steps).toBe(ONBOARDING_STEPS);
    expect(o.importTabs).toBe(IMPORT_TABS);
    expect(o.profile).toMatchObject({ name: 'Green Valley Primary School', types: ['Primary School', 'Nursery School'], countries: ['Uganda', 'Ghana'], city: 'Kampala' });
    expect(o.profile.crest).toEqual({ uri: 'http://api.test/api/v1/media/abc/?exp=1&sig=x' });
    expect(o.profile.banner).toBeNull();
    expect(o.curricula).toEqual([
      { key: 'uneb', name: 'Uganda CBC', body: 'Uganda competency-based curriculum', flag: CURRICULUM_FLAGS.uneb },
      { key: 'custom', name: 'Custom', body: 'Create your own', flag: null },
    ]);
    expect(o.plans).toEqual([{ key: 'growth', name: 'Maple Growth', body: 'More capacity.', price: 3500000, learners: 700, recommended: true, features: ['One', 'Two'] }]);
  });

  it('starts on the first step not done, and on the last when all are', () => {
    expect(stepsDone(page.steps)).toEqual([0, 2]);
    expect(firstOpen(stepsDone(page.steps))).toBe(1);
    expect(firstOpen([])).toBe(0);
    expect(firstOpen([0, 1, 2, 3])).toBe(4);
    expect(firstOpen([0, 1, 2, 3, 4])).toBe(4);
  });

  it('sends step one with the school, and the pictures only when new ones were uploaded', () => {
    const o = onboardingFromApi(page, 'http://api.test', me);
    expect(profileBody(o.profile, 7, {})).toEqual({
      school: 7,
      name: 'Green Valley Primary School',
      type: 'Primary School',
      country: 'Uganda',
      city: 'Kampala',
      address: '123 Acacia Road, Kampala',
      motto: 'Learning Today, Leading Tomorrow',
      website: 'https://www.greenvalley.edu.ug',
      exam_centre_number: 'P0417',
      primary: '#223A58',
      secondary: '#D97706',
    });
    expect(profileBody(o.profile, null, { logo: 'm1' })).toMatchObject({ school: 0, logo: 'm1' });
  });
});

describe('the classes import’s answer', () => {
  it('names the first rows it left out and counts the rest', () => {
    const { classesDetail } = jest.requireActual<typeof import('./onboarding-api')>('./onboarding-api');
    const skipped = [1, 2, 3, 4, 5].map((n) => ({ row: n + 1, problem: `Problem ${n}` }));
    expect(classesDetail({ detail: 'Created 2 classes.', skipped })).toBe('Created 2 classes. Row 2: Problem 1. Row 3: Problem 2. Row 4: Problem 3. And 2 more.');
    expect(classesDetail({ detail: 'Created 1 class.', skipped: [] })).toBe('Created 1 class.');
  });
});

describe("the wizard's sidebar", () => {
  /** The route file an address opens, or undefined when none does. */
  function routeFile(href: string): string | undefined {
    const { existsSync } = jest.requireActual<typeof import('fs')>('fs');
    const path = jest.requireActual<typeof import('path')>('path');
    const app = path.resolve(__dirname, '../../../app/(app)');
    if (href === '/') return path.join(app, 'index.tsx');
    const base = path.join(app, href);
    return [`${base}.tsx`, path.join(base, 'index.tsx')].find((f) => existsSync(f));
  }

  test('opens a page for every item, never a redirect to somewhere else (audit D-07)', () => {
    const { readFileSync } = jest.requireActual<typeof import('fs')>('fs');
    for (const item of ONBOARDING_NAV) {
      const file = routeFile(item.href);
      expect({ item: item.label, file: file ? 'found' : 'missing' }).toEqual({ item: item.label, file: 'found' });
      expect({ item: item.label, redirects: /<Redirect\b/.test(readFileSync(file as string, 'utf8')) }).toEqual({
        item: item.label,
        redirects: false,
      });
    }
  });

  test("puts Billing on the school's Subscription & Billing page", () => {
    expect(ONBOARDING_NAV.find((i) => i.label === 'Billing')?.href).toBe('/admin/subscription');
  });
});
