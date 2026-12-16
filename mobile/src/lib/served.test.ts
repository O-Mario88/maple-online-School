import fs from 'fs';
import path from 'path';

import { isServed, UNBUILT } from './served';

const APP = path.join(__dirname, '..', 'app');

/** Every route file's path pattern, with (group) folders dropped: "learn/library/[id]". */
function routePatterns(): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.tsx') && !e.name.startsWith('_') && !e.name.startsWith('+')) {
        out.push(path.relative(APP, p).replace(/\([^)]*\)\//g, '').replace(/\.tsx$/, '').replace(/\/index$/, ''));
      }
    }
  };
  walk(APP);
  return out;
}

describe('the routes a real build does not serve (T-06, D2)', () => {
  it('names only route files that exist', () => {
    const routes = routePatterns();
    expect(UNBUILT.filter((r) => !routes.includes(r.slice(1)))).toEqual([]);
  });

  it('matches paths, dynamic segments and query strings', () => {
    expect(isServed('/design-system')).toBe(false);
    expect(isServed('/help')).toBe(true);
    expect(isServed('/counseling/session-12')).toBe(true);
    expect(isServed('/pay/abc123')).toBe(true);
    expect(isServed({ pathname: '/design-system', params: { tab: 'colour' } })).toBe(false);
    expect(isServed('/design-system?tab=colour')).toBe(false);
    expect(isServed({ pathname: '/shorts', params: { tag: 'maths' } })).toBe(true);
    expect(isServed('/shorts?tag=maths')).toBe(true);
    expect(isServed('/universities/kampala-lakes-university')).toBe(true);
    expect(isServed('/schools?role=school')).toBe(true);
    expect(isServed('/@sarah-kimani')).toBe(true);
    expect(isServed('/curriculums')).toBe(true);
    expect(isServed('/terms')).toBe(true);
    expect(isServed('/learn/library/12')).toBe(true);
    expect(isServed('/schools-network')).toBe(true);
    // Old addresses that only redirect into a page are served once the page they lead to is.
    expect(isServed('/command/revenue')).toBe(true);
    expect(isServed('/command/payouts')).toBe(true);
    expect(isServed('/command/finance/integrations')).toBe(true);
    expect(isServed('/command/finance/tax')).toBe(true);
  });

  it('serves everything in sample builds', () => {
    expect(isServed('/qr-login', true)).toBe(true);
  });
});
