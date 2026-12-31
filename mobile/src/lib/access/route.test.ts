import { accessRedirect, pageAddress, pageAfterPricing } from './route';

describe('where the free month sends people', () => {
  test('once it has ended, the first page they open goes to Pricing, once a visit', () => {
    expect(accessRedirect({ path: '/', phase: 'locked', lock: null, pricingSeen: false })).toBe('/plans');
    expect(accessRedirect({ path: '/', phase: 'locked', lock: null, pricingSeen: true })).toBeNull();
    expect(accessRedirect({ path: '/plans', phase: 'locked', lock: null, pricingSeen: false })).toBeNull();
  });

  test('Pricing keeps the page they asked for, so their choice leads back to it', () => {
    const asked = { path: '/learn/assignments', page: '/learn/assignments?tab=due', phase: 'locked', lock: null } as const;
    expect(accessRedirect({ ...asked, pricingSeen: false })).toBe('/plans?next=%2Flearn%2Fassignments%3Ftab%3Ddue');
    expect(accessRedirect({ ...asked, pricingSeen: true })).toBeNull();
  });

  test('the pages where a plan is paid for open straight away', () => {
    expect(accessRedirect({ path: '/learn/billing', phase: 'locked', lock: null, pricingSeen: false })).toBeNull();
    expect(accessRedirect({ path: '/admin/subscription', phase: 'locked', lock: null, pricingSeen: false })).toBeNull();
    // Nor is anyone reporting a safety concern asked to pay first.
    expect(accessRedirect({ path: '/report-concern', phase: 'locked', lock: null, pricingSeen: false })).toBeNull();
  });

  test('the address keeps what follows the ?, and not again what the path names', () => {
    expect(pageAddress('/learn/library/abc', { id: 'abc' })).toBe('/learn/library/abc');
    expect(pageAddress('/learn/paper', { id: '12', question: '3' })).toBe('/learn/paper?id=12&question=3');
    expect(pageAddress('/', {})).toBe('/');
  });

  test('only a page of Maple is ever gone back to', () => {
    expect(pageAfterPricing('/learn/assignments?tab=due')).toBe('/learn/assignments?tab=due');
    for (const next of [undefined, '', 'https://example.org', '//example.org', '/\\example.org', '/plans', '/plans?next=/plans']) expect(pageAfterPricing(next)).toBeNull();
  });

  test('a page the plan opens goes to Pricing', () => {
    expect(accessRedirect({ path: '/learn/lesson', phase: 'locked', lock: { reason: 'pay' }, pricingSeen: true })).toBe('/plans');
  });

  test('a page above their plan goes to Pricing, asking for the plan that opens it', () => {
    expect(accessRedirect({ path: '/learn/live-room', phase: 'paid', lock: { reason: 'upgrade', needs: 'pro' }, pricingSeen: true })).toBe('/plans?need=pro');
  });

  test('a visitor browsing free goes to sign-up', () => {
    expect(accessRedirect({ path: '/learn/lesson', phase: null, lock: { reason: 'signup' }, pricingSeen: false })).toBe('/sign-up');
  });

  test('during the trial, or on a plan, nothing moves', () => {
    expect(accessRedirect({ path: '/', phase: 'trial', lock: null, pricingSeen: false })).toBeNull();
    expect(accessRedirect({ path: '/', phase: 'paid', lock: null, pricingSeen: false })).toBeNull();
    expect(accessRedirect({ path: '/', phase: null, lock: null, pricingSeen: false })).toBeNull();
  });
});
