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
    expect(isServed('/verify')).toBe(false);
    expect(isServed('/help')).toBe(true);
    expect(isServed('/universities/kampala-lakes-university')).toBe(false);
    expect(isServed({ pathname: '/universities', params: { country: 'UG' } })).toBe(false);
    expect(isServed('/universities?q=kampala')).toBe(false);
    expect(isServed('/schools?role=school')).toBe(true);
    expect(isServed('/@sarah-kimani')).toBe(true);
    expect(isServed('/curriculums')).toBe(true);
    expect(isServed('/terms')).toBe(true);
    expect(isServed('/learn/library/12')).toBe(true);
    expect(isServed('/schools-network')).toBe(true);
  });

  it('holds the offline page until lessons can be downloaded to the device', () => {
    expect(isServed('/learn/offline')).toBe(false);
    expect(isServed('/learn/offline', true)).toBe(true);
  });

  it('serves everything in sample builds', () => {
    expect(isServed('/verify', true)).toBe(true);
  });
});
