import fs from 'node:fs';
import path from 'node:path';

import { activeKey, forLearnerContext, learnerMenuContext, navFor, tabBar } from '@/lib/navigation';
import { learnerHome } from '@/mock/learner-home';

const APP_DIR = path.resolve(__dirname, '../../../app/(app)');
const LEARN_APP_DIR = path.join(APP_DIR, 'learn');

/** Sub-routes entered from cards/links on a parent page (still highlighted via `also` in MENUS.learner). */
const SUB_ROUTES = new Set([
  '/learn/apply',
  '/learn/course',
  '/learn/exams/apply',
  '/learn/exams/centres',
  '/learn/exams/compare',
  '/learn/exams/visit',
  '/learn/exams/confirmed',
  '/learn/exams/directory',
  '/learn/exams/pass',
  '/learn/lesson',
  '/learn/library/read',
  '/learn/live-room',
  '/learn/offline',
  '/learn/schools',
]);

const ALL_LEARNER_PAGES = [
  '/',
  '/learn/plan',
  '/learn/subjects',
  '/learn/lessons',
  '/learn/live',
  '/learn/assignments',
  '/learn/progress',
  '/learn/library',
  '/network',
  '/learn/careers',
  '/learn/exams',
  '/learn/applications',
  '/learn/explore',
  '/learn/shorts',
  '/learn/paper',
  '/learn/past-papers',
  '/learn/passport',
  '/learn/squads',
  '/learn/projects',
  '/learn/account',
  '/learn/billing',
  '/fees',
  '/curriculum',
] as const;

function routeFileExists(href: string): boolean {
  const clean = href.split(/[?#]/, 1)[0].replace(/^\//, '');
  if (!clean) return fs.existsSync(path.join(APP_DIR, 'index.tsx'));
  return (
    fs.existsSync(path.join(APP_DIR, `${clean}.tsx`)) ||
    fs.existsSync(path.join(APP_DIR, clean, 'index.tsx'))
  );
}

function discoverStaticLearnRoutes(dir: string, prefix = '/learn'): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('[')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...discoverStaticLearnRoutes(full, `${prefix}/${entry.name}`));
    } else if (entry.name.endsWith('.tsx')) {
      const stem = entry.name.replace(/\.tsx$/, '');
      const route = stem === 'index' ? prefix : `${prefix}/${stem}`;
      if (!SUB_ROUTES.has(route)) out.push(route);
    }
  }
  return out.sort();
}

describe('Learner sidebar, top bar, and phone tab navigation consistency', () => {
  it('links every Learner menu item, each page inside one, and learnerHome.nav item to a real route', () => {
    const liveItems = navFor('learner', false).flatMap((i) => [i, ...(i.sections ?? [])]);
    const mockItems = navFor('learner', true).flatMap((i) => [i, ...(i.sections ?? [])]);

    for (const [source, items] of [
      ['MENUS.learner (live)', liveItems],
      ['MENUS.learner (mock)', mockItems],
    ] as const) {
      const broken = items.filter((i) => !routeFileExists(i.href)).map((i) => `${source}: ${i.label} -> ${i.href}`);
      expect(broken).toEqual([]);
    }

    const homeBroken = learnerHome.nav
      .map((i) => ({ label: i.label, href: typeof i.href === 'string' ? i.href : i.href.pathname }))
      .filter((i) => !routeFileExists(i.href))
      .map((i) => `learnerHome.nav: ${i.label} -> ${i.href}`);
    expect(homeBroken).toEqual([]);
  });

  it('exposes every static Learner page in live MENUS.learner and highlights it via activeKey', () => {
    const discoveredLearn = discoverStaticLearnRoutes(LEARN_APP_DIR);
    const expectedLearn = ALL_LEARNER_PAGES.filter((p) => p.startsWith('/learn/')).sort();
    expect(discoveredLearn).toEqual(expectedLearn);

    const liveMenu = navFor('learner', false);
    const liveHrefs = new Set(liveMenu.flatMap((i) => [i.href, ...(i.sections ?? []).map((s) => s.href)]));
    for (const page of ALL_LEARNER_PAGES) {
      expect(liveHrefs.has(page)).toBe(true);
      expect(activeKey(liveMenu, page)).toBeTruthy();
    }
    for (const sub of SUB_ROUTES) {
      expect(activeKey(liveMenu, sub)).toBeTruthy();
    }
  });

  it('keeps the Learner phone tab bar on Home, Subjects, Classes, Library + More in both live and mock builds', () => {
    for (const mock of [false, true]) {
      const bar = tabBar(navFor('learner', mock));
      expect(bar.tabs.map((t) => t.short ?? t.label)).toEqual(['Home', 'Subjects', 'Classes', 'Library']);
      expect(bar.more).toBe(true);
      for (const tab of bar.tabs) {
        expect(routeFileExists(tab.href)).toBe(true);
      }
    }
  });

  it('gives every page one owner: no two learner items share an href, and each page lights its own item', () => {
    // The approved design's one exception: Past Papers sits under the Library crumbs, so Library lights there.
    const designOwners: Record<string, string> = { '/learn/past-papers': 'library' };
    for (const mock of [false, true]) {
      const menu = navFor('learner', mock);
      const hrefs = menu.map((i) => i.href);
      expect(hrefs.filter((h, n) => hrefs.indexOf(h) !== n)).toEqual([]);
      for (const item of menu) {
        expect(activeKey(menu, item.href)).toBe(designOwners[item.href] ?? item.key);
      }
    }
  });

  it('keeps school-only pages (school fees) for learners who have a school, and every learner keeps independent learning', () => {
    const menu = navFor('learner', false);
    const independent = forLearnerContext(menu, []);
    const atSchool = forLearnerContext(menu, [{ id: 4, name: 'Kampala Hill School' }]);
    expect(independent.map((i) => i.key)).not.toContain('fees');
    expect(atSchool.map((i) => i.key)).toContain('fees');
    // Nothing else changes but the pages only an independent learner uses: a school never takes independent learning away.
    expect(atSchool.filter((i) => i.key !== 'fees').map((i) => i.key)).toEqual(independent.filter((i) => !i.independentOnly).map((i) => i.key));
    // Until the learner's schools are known (and in the design build), the menu is the whole design.
    expect(forLearnerContext(menu, null)).toEqual(menu);
  });

  it("gives an independent learner the Examinations & Schools group, which a school's learner sits through their school", () => {
    const menu = navFor('learner', false);
    const independent = forLearnerContext(menu, []);
    const atSchool = forLearnerContext(menu, [{ id: 4, name: 'Kampala Hill School' }]);
    const exams = independent.find((i) => i.key === 'exams-registration');
    expect(exams).toMatchObject({ label: 'National Exam Registration', href: '/learn/exams', group: 'Examinations & Schools' });
    expect(atSchool.map((i) => i.key)).not.toContain('exams-registration');
    // The group sits ahead of More, and the menu keeps one owner for the page.
    expect(independent.findIndex((i) => i.group === 'Examinations & Schools')).toBeLessThan(independent.findIndex((i) => i.group === 'More'));
    expect(activeKey(independent, '/learn/exams')).toBe('exams-registration');
    expect(activeKey(independent, '/learn/exams/apply')).toBe('exams-registration');
    // Discover Schools owns the centres, the country directory, the comparison and each school's profile.
    expect(independent.filter((i) => i.group === 'Examinations & Schools').map((i) => i.label)).toEqual(['National Exam Registration', 'Discover Schools', 'My Applications']);
    expect(atSchool.map((i) => i.key)).not.toContain('discover-schools');
    for (const path of ['centres', 'directory', 'compare', 'schools/lakeview']) expect(activeKey(independent, `/learn/exams/${path}`)).toBe('discover-schools');
  });

  it("keeps a learner's menu state in their school's context, else their independent learning's", () => {
    expect(learnerMenuContext(undefined)).toBeUndefined();
    expect(learnerMenuContext({ schools: [] })).toBeNull();
    expect(learnerMenuContext({ schools: [{ id: 4 }, { id: 9 }] })).toBe(4);
  });
});
