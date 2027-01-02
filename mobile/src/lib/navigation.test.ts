import { activeKey, fitPhoneTabs, type NavItem, parentHomeMenu, forWorkspace, hiddenInWorkspace, isLearnerAccount, navFor, navMode, portalsFor, PORTALS, CLASSROOM, type Person, PUBLIC_PREVIEWS, SHARED_PREVIEWS, onlyAllowed, phoneTabSlots, tabBar, TOP_BAR_MAX, topBarMax, topBarSplit, openSections, sectionsOf } from './navigation';

const person = (role: string, memberships: { role: string; status?: string }[] = [], children = 0): Person => ({
  role,
  memberships: memberships.map((m) => ({ role: m.role, status: m.status ?? 'active' })),
  children: Array.from({ length: children }, (_, i) => ({ user_id: i + 1 })),
});

describe('portalsFor', () => {
  it('gives each account the portals its roles allow, main role first', () => {
    expect(portalsFor(person('student'))).toEqual(['learner']);
    expect(portalsFor(person('parent', [], 2))).toEqual(['parent']);
    expect(portalsFor(person('admin'))).toEqual(['command']);
    expect(portalsFor(person('teacher', [{ role: 'subject_teacher' }]))).toEqual(['teacher']);
  });

  it('adds the school portal for leaders and the bursar', () => {
    expect(portalsFor(person('teacher', [{ role: 'headteacher' }]))).toEqual(['school', 'teacher']);
    expect(portalsFor(person('teacher', [{ role: 'registrar' }]))).toEqual(['school', 'teacher']);
    expect(portalsFor(person('institution'))).toEqual(['school']);
  });

  it('adds the parent portal for staff who also have children', () => {
    expect(portalsFor(person('teacher', [{ role: 'class_teacher' }], 1))).toEqual(['teacher', 'parent']);
  });

  it('ignores memberships that are not active', () => {
    expect(portalsFor(person('teacher', [{ role: 'headteacher', status: 'suspended' }]))).toEqual(['teacher']);
  });
});

// Audit D-08 (Edwin agreed, 22 Dec 2026): each item in a menu has its own address, so the item opened shows as open.
describe('every menu item has its own address', () => {
  const flat = (items: readonly NavItem[]): NavItem[] => items.flatMap((i) => [i, ...flat((i.sections ?? []).filter((s) => s.key !== i.key))]);
  const menus: [string, readonly NavItem[]][] = [...PORTALS.map((p) => [p, navFor(p)] as [string, readonly NavItem[]]), ['parent home', parentHomeMenu()]];
  it.each(menus)('%s', (_name, items) => {
    const byHref = new Map<string, string[]>();
    for (const i of flat(items)) byHref.set(i.href, [...(byHref.get(i.href) ?? []), i.key]);
    expect([...byHref].filter(([, keys]) => keys.length > 1)).toEqual([]);
  });
});

describe('navFor', () => {
  it.each(PORTALS)('%s starts with Home and has no duplicate items', (portal) => {
    for (const mock of [false, true]) {
      const items = navFor(portal, mock);
      expect(items[0].href).toBe('/');
      expect(new Set(items.map((i) => i.key)).size).toBe(items.length);
    }
  });

  it.each(PORTALS)('%s hides design-only screens unless mock data is on', (portal) => {
    expect(navFor(portal, false).some((i) => i.preview)).toBe(false);
    expect(navFor(portal, true).length).toBeGreaterThanOrEqual(navFor(portal, false).length);
  });

  it('gives staff and families messages, but not learners', () => {
    expect(navFor('teacher').some((i) => i.href === '/messages')).toBe(true);
    expect(navFor('parent').some((i) => i.href === '/messages')).toBe(true);
    expect(navFor('learner', true).some((i) => i.href === '/messages')).toBe(false);
  });

  it('only shows school set-up to the school portal', () => {
    expect(navFor('school').some((i) => i.href === '/admin/onboarding')).toBe(true);
    expect(navFor('learner', true).some((i) => i.href === '/admin/onboarding')).toBe(false);
  });

  it('lets school admins reach every school-admin design page from the menu in a design build', () => {
    const hrefs = navFor('school', true).map((i) => i.href);
    for (const page of [
      '/admin/onboarding',
      '/admin/academics',
      '/admin/rosters',
      '/admin/timetable',
      '/admin/attendance',
      '/admin/scan',
      '/admin/report-cards',
      '/admin/library',
      '/admin/finance/fees',
      '/admin/finance/ledger',
      '/admin/finance/accounting',
      '/admin/finance/chart-of-accounts',
      '/admin/finance/journal-entries',
      '/admin/settings',
    ]) {
      expect(hrefs).toContain(page);
    }
  });

  it('lists the school-admin pages that run on the real API in a real build', () => {
    const hrefs = navFor('school', false).map((i) => i.href);
    for (const page of ['/admin/onboarding', '/admin/timetable', '/admin/report-cards', '/admin/attendance', '/admin/rosters', '/admin/academics', '/admin/finance/ledger']) {
      expect(hrefs).toContain(page);
    }
  });

  it('lets platform admins reach every Maple Command page from the menu in both design and live builds', () => {
    const pages = [
      '/command/overview',
      '/command/trust',
      '/command/trust-queue',
      '/command/institutions',
      '/command/curricula',
      '/command/alignment',
      '/command/finance/revenue',
      '/command/finance/payouts',
      '/command/finance/invoices',
      '/command/finance/tax',
      '/command/finance/subscriptions',
      '/command/finance/transactions',
      '/command/finance/settlements',
      '/command/finance/receivables',
      '/command/finance/revenue-recognition',
      '/command/finance/contracts',
      '/command/finance/teacher-payables',
      '/command/finance/expenses',
      '/command/finance/payroll',
      '/command/finance/accounting',
      '/command/finance/forecast',
      '/command/finance/reports',
      '/command/finance/profitability',
      '/command/finance/integrations',
      '/command/ops',
      '/command/security',
      '/command/security/audit-logs',
      '/command/security/data-requests',
      '/command/security/support',
      '/command/communications',
      '/command/communications/announcements',
      '/command/communications/broadcasts',
    ];
    for (const mock of [true, false]) {
      const hrefs = navFor('command', mock).map((i) => i.href);
      for (const page of pages) {
        expect(hrefs).toContain(page);
      }
    }
  });

  it('exposes every live school-admin page in both design and real builds', () => {
    const pages = [
      '/admin/onboarding',
      '/admin/academics',
      '/admin/admissions',
      '/admin/rosters',
      '/admin/timetable',
      '/admin/attendance',
      '/admin/scan',
      '/admin/report-cards',
      '/admin/library',
      '/admin/finance/fees',
      '/admin/finance/ledger',
      '/admin/finance/accounting',
      '/admin/finance/chart-of-accounts',
      '/admin/finance/journal-entries',
      '/admin/growth',
      '/network/school',
      '/admin/school-profile',
      '/admin/settings',
      '/admin/subscription',
    ];
    for (const mock of [true, false]) {
      const hrefs = navFor('school', mock).map((i) => i.href);
      for (const page of pages) {
        expect(hrefs).toContain(page);
      }
    }
  });

  it('sends learners to the designed pages once they run on the API, in every build', () => {
    const href = (mock: boolean, key: string) => navFor('learner', mock).find((i) => i.key === key)?.href;
    for (const mock of [true, false]) {
      expect(href(mock, 'assignments')).toBe('/learn/assignments');
      expect(href(mock, 'library')).toBe('/learn/library');
      expect(href(mock, 'lessons')).toBe('/learn/live');
    }
  });

  it('sends learners to the designed pages when mock data is on, and to the live pages otherwise', () => {
    const href = (mock: boolean, key: string) => navFor('learner', mock).find((i) => i.key === key)?.href;
    expect(href(true, 'lessons')).toBe('/learn/live');
    expect(href(true, 'library')).toBe('/learn/library');
    expect(href(true, 'projects')).toBe('/learn/projects');
    expect(href(true, 'exam')).toBe('/learn/paper');
  });

  it('gives the learner the home design’s phone tabs: Home, Subjects, Classes and Library, then More', () => {
    const bar = tabBar(navFor('learner', true));
    expect(bar.tabs.map((i) => i.short ?? i.label)).toEqual(['Home', 'Subjects', 'Classes', 'Library']);
    expect(bar.more).toBe(true);
    // The course page is on the API, so a real build keeps the Subjects tab.
    expect(tabBar(navFor('learner', false)).tabs.map((i) => i.short ?? i.label)).toEqual(['Home', 'Subjects', 'Classes', 'Library']);
  });

  it('lights Classes and Library on both their designed and live pages', () => {
    const items = navFor('learner', true);
    expect(activeKey(items, '/learn/live')).toBe('lessons');
    expect(activeKey(items, '/learn/library')).toBe('library');
    expect(activeKey(items, '/learn/library/maths-olevel')).toBe('library');
  });

  // Every menu entry must open a real screen. (Jest runs in Node; the app has no Node types.)
  it.each(PORTALS)('every %s menu entry has a route file', (portal) => {
    /* eslint-disable @typescript-eslint/no-require-imports */
    const fs: { existsSync(p: string): boolean } = require('fs');
    const path: { join(...parts: string[]): string } = require('path');
    /* eslint-enable @typescript-eslint/no-require-imports */
    const app = path.join(dirname, '..', 'app', '(app)');
    for (const item of navFor(portal, true)) {
      // A query (Children opens Settings on its Children tab) is not part of the route's file.
      const route = item.href.split('?')[0];
      const base = route === '/' ? 'index' : route.slice(1);
      const found = [`${base}.tsx`, path.join(base, 'index.tsx')].some((f) => fs.existsSync(path.join(app, f)));
      expect({ href: item.href, found }).toEqual({ href: item.href, found: true });
    }
  });
});

declare const __dirname: string;
const dirname = __dirname;

describe('tabBar', () => {
  const items = (n: number) => navFor('school', true).slice(0, n);

  it('shows every item when five or fewer fit', () => {
    expect(tabBar(items(5))).toEqual({ tabs: items(5), more: false });
  });

  it('shows four and a More tab when there are more', () => {
    expect(tabBar(items(7))).toEqual({ tabs: items(4), more: true });
  });

  it('fits as many tabs as the phone has room for, More included', () => {
    expect(tabBar(items(7), 4)).toEqual({ tabs: items(3), more: true });
    expect(tabBar(items(7), 6)).toEqual({ tabs: items(5), more: true });
    expect(tabBar(items(7), 7)).toEqual({ tabs: items(7), more: false });
  });

  it('keeps a menu’s named tabs first and fills a wider phone from the rest of the menu in order', () => {
    const learner = navFor('learner', false);
    const label = (n: number) => tabBar(learner, n).tabs.map((i) => i.short ?? i.label);
    expect(label(5)).toEqual(['Home', 'Subjects', 'Classes', 'Library']);
    expect(label(4)).toEqual(['Home', 'Subjects', 'Classes']);
    const rest = learner.filter((i) => i.tab === undefined).map((i) => i.short ?? i.label);
    expect(label(7)).toEqual(['Home', 'Subjects', 'Classes', 'Library', ...rest.slice(0, 2)]);
  });
});

describe('phoneTabSlots', () => {
  it('gives the approved five tabs on the phones the designs are drawn for, fewer on small ones and more on wide ones', () => {
    expect(phoneTabSlots(320)).toBe(4);
    expect(phoneTabSlots(359)).toBe(4);
    expect(phoneTabSlots(360)).toBe(5);
    expect(phoneTabSlots(375)).toBe(5);
    expect(phoneTabSlots(430)).toBe(5);
    expect(phoneTabSlots(480)).toBe(6);
    expect(phoneTabSlots(600)).toBe(7);
    expect(phoneTabSlots(959)).toBe(7);
  });
});

describe('fitPhoneTabs', () => {
  const t = (label: string, href = `/${label.toLowerCase()}`) => ({ label, href });
  const designed = [t('Home', '/'), t('Students'), t('Academics'), t('Reports'), t('More')];
  const extras = [t('Home', '/'), t('Messages'), t('Students'), t('Timetable'), t('Finance')];

  it('keeps the designed bar where it fits', () => {
    expect(fitPhoneTabs(designed, 5, extras)).toEqual(designed);
  });

  it('drops the last tabs before More on a small phone; More still opens them', () => {
    expect(fitPhoneTabs(designed, 4, extras).map((x) => x.label)).toEqual(['Home', 'Students', 'Academics', 'More']);
  });

  it('adds menu pages not already on the bar, in menu order, before More on a wide phone', () => {
    expect(fitPhoneTabs(designed, 6, extras).map((x) => x.label)).toEqual(['Home', 'Students', 'Academics', 'Reports', 'Messages', 'More']);
    expect(fitPhoneTabs(designed, 7, extras).map((x) => x.label)).toEqual(['Home', 'Students', 'Academics', 'Reports', 'Messages', 'Timetable', 'More']);
    expect(fitPhoneTabs(designed, 9, extras.slice(0, 2)).map((x) => x.label)).toEqual(['Home', 'Students', 'Academics', 'Reports', 'Messages', 'More']);
  });

  it('passes over pages whose names are too long to read on a tab', () => {
    const long = [t('Institutional Onboarding', '/command/onboarding'), t('Academic Structure', '/admin/academics/structure'), t('Messages')];
    expect(fitPhoneTabs(designed, 6, long).map((x) => x.label)).toEqual(['Home', 'Students', 'Academics', 'Reports', 'Messages', 'More']);
  });
});

describe('activeKey', () => {
  const items = navFor('teacher');

  it('matches Home only on the root path', () => {
    expect(activeKey(items, '/')).toBe('home');
    expect(activeKey(items, '/learn/live')).toBe('lessons');
  });

  it('matches nested paths to their section', () => {
    expect(activeKey(items, '/learn/library/maths-olevel')).toBe('library');
  });

  it('lights Classes on the learner live hub, as the reference shows', () => {
    expect(activeKey(navFor('learner', true), '/learn/live')).toBe('lessons');
  });

  it('lights Library on Past Papers, which the design puts under the Library crumbs', () => {
    expect(activeKey(navFor('learner', true), '/learn/past-papers')).toBe('library');
    expect(activeKey(navFor('learner', false), '/learn/past-papers')).toBe('library');
  });

  it('is undefined for screens outside the menu', () => {
    expect(activeKey(items, '/mark/3')).toBeUndefined();
  });

  // Public pages sit at the app root, outside the signed-in group, and the
  // root layout must not put them behind the sign-in guard.
  it('every public preview page has a root route the guard leaves open', () => {
    /* eslint-disable @typescript-eslint/no-require-imports */
    const fs: { existsSync(p: string): boolean; readFileSync(p: string, e: string): string } = require('fs');
    const path: { join(...parts: string[]): string } = require('path');
    /* eslint-enable @typescript-eslint/no-require-imports */
    const app = path.join(dirname, '..', 'app');
    const layout = fs.readFileSync(path.join(app, '_layout.tsx'), 'utf8');
    const guarded = layout.slice(layout.indexOf('<Stack.Protected'), layout.lastIndexOf('</Stack.Protected>'));
    expect(PUBLIC_PREVIEWS.length).toBeGreaterThan(0);
    for (const page of PUBLIC_PREVIEWS) {
      // A dynamic page names its route file, e.g. courses/[slug].
      const name = 'route' in page ? page.route : page.href.slice(1);
      expect({ name, found: fs.existsSync(path.join(app, `${name}.tsx`)) }).toEqual({ name, found: true });
      expect({ name, guarded: guarded.includes(`name="${name}"`) }).toEqual({ name, guarded: false });
      expect({ name, listed: layout.includes(`name="${name}"`) }).toEqual({ name, listed: true });
    }
  });

  // The AI helper, report-a-concern and checkout open over any portal, so they
  // live in the signed-in group rather than in one portal's menu.
  it.each(SHARED_PREVIEWS.map((p) => p.href))('shared screen %s has a signed-in route', (href) => {
    /* eslint-disable @typescript-eslint/no-require-imports */
    const fs: { existsSync(p: string): boolean } = require('fs');
    const path: { join(...parts: string[]): string } = require('path');
    /* eslint-enable @typescript-eslint/no-require-imports */
    expect(fs.existsSync(path.join(dirname, '..', 'app', '(app)', `${href.slice(1)}.tsx`))).toBe(true);
  });

  it('puts the full-screen classroom behind the sign-in guard', () => {
    /* eslint-disable @typescript-eslint/no-require-imports */
    const fs: { existsSync(p: string): boolean; readFileSync(p: string, e: string): string } = require('fs');
    const path: { join(...parts: string[]): string } = require('path');
    /* eslint-enable @typescript-eslint/no-require-imports */
    const app = path.join(dirname, '..', 'app');
    expect(fs.existsSync(path.join(app, `${CLASSROOM.route}.tsx`))).toBe(true);
    const layout = fs.readFileSync(path.join(app, '_layout.tsx'), 'utf8');
    const start = layout.indexOf('<Stack.Protected guard={signedIn}>');
    const signedIn = layout.slice(start, layout.indexOf('</Stack.Protected>', start));
    expect(signedIn).toContain(`name="${CLASSROOM.route}"`);
  });
});

describe('the pricing page', () => {
  test('learners, teachers and schools find Pricing in their menu when plans have their content', () => {
    for (const portal of ['learner', 'teacher', 'school'] as const) {
      expect(navFor(portal, true).find((i) => i.key === 'pricing')).toMatchObject({ label: 'Pricing', href: '/plans' });
    }
  });

  test('parents and Maple staff have no plan, so no Pricing; nor does a deployment build yet', () => {
    expect(navFor('parent', true).some((i) => i.key === 'pricing')).toBe(false);
    expect(navFor('command', true).some((i) => i.key === 'pricing')).toBe(false);
    expect(navFor('learner', false).some((i) => i.key === 'pricing')).toBe(false);
  });
});

describe('the learner menu', () => {
  const items = navFor('learner', true);

  test('the sidebar lists the main pages in the references’ order, then Examinations & Schools, the rest under More', () => {
    expect(items.filter((i) => !i.group).map((i) => i.label)).toEqual(['Home', 'My Plan', 'Subjects', 'Video Lessons', 'Live Classes', 'Assignments', 'Library', 'School Network']);
    expect([...new Set(items.filter((i) => i.group).map((i) => i.group))]).toEqual(['Examinations & Schools', 'More']);
    expect(items.filter((i) => i.group).map((i) => i.key)).toEqual(expect.arrayContaining(['explore', 'exam', 'past-papers', 'passport', 'squad', 'projects', 'account', 'billing']));
  });

  // Edwin, 1 Jan 2027: Shorts is a tab of Video Lessons, which stays lit on an old link to it.
  test('Shorts belongs to Video Lessons, not to the menu', () => {
    expect(items.some((i) => i.key === 'shorts')).toBe(false);
    for (const path of ['/learn/lessons', '/learn/shorts', '/learn/lesson']) expect(activeKey(items, path)).toBe('video-lessons');
    expect(navFor('teacher', true).some((i) => i.key === 'shorts-creator')).toBe(true);
  });

  test('a real build serves Projects, which read the API', () => {
    const real = navFor('learner', false);
    expect(real.find((i) => i.key === 'projects')).toMatchObject({ href: '/learn/projects', group: 'More' });
  });

  test('has no Offline page: the library is where offline reading belongs', () => {
    expect(items.map((i) => i.href)).not.toContain('/learn/offline');
  });

  test('phone tabs are picked from the same list, not by position', () => {
    expect(tabBar(items).tabs.map((i) => i.key)).toEqual(['home', 'subjects', 'lessons', 'library']);
  });

  test.each([true, false])('My Plan holds Progress and Career Compass, which are no menu items of their own (design: %s)', (design) => {
    const menu = navFor('learner', design);
    expect(menu.filter((i) => i.key === 'plan')).toHaveLength(1);
    expect(menu.map((i) => i.key)).not.toEqual(expect.arrayContaining(['progress']));
    expect(menu.map((i) => i.key)).not.toEqual(expect.arrayContaining(['careers']));
    expect(menu.map((i) => i.href)).not.toContain('/learn/progress');
    expect(menu.map((i) => i.href)).not.toContain('/learn/careers');
    expect(sectionsOf(menu, 'plan').map((s) => [s.label, s.href])).toEqual([
      ['My Plan', '/learn/plan'],
      ['Progress', '/learn/progress'],
      ['Career Compass', '/learn/careers'],
    ]);
  });

  test('a learner whose plan does not open My Plan goes from it to the first of its pages that does', () => {
    const locked = (href: string) => href === '/learn/plan' || href === '/learn/careers';
    const menu = openSections(items, locked);
    const plan = menu.find((i) => i.key === 'plan');
    expect(plan?.href).toBe('/learn/progress');
    for (const path of ['/learn/plan', '/learn/progress', '/learn/careers']) expect(activeKey(menu, path)).toBe('plan');
    expect(openSections(items, () => false)).toEqual(items);
    // Nothing of it is open: it still leads to My Plan, which says what opens it.
    expect(openSections(items, (href) => (sectionsOf(items, 'plan').map((s) => s.href)).includes(href)).find((i) => i.key === 'plan')?.href).toBe('/learn/plan');
  });

  test('pages inside a section light that section', () => {
    for (const path of ['/learn/plan', '/learn/progress', '/learn/careers', '/universities', '/universities/kampala-lakes-university']) expect(activeKey(items, path)).toBe('plan');
    expect(activeKey(items, '/learn/apply')).toBe('schools');
    expect(activeKey(items, '/learn/lesson')).toBe('video-lessons');
    expect(activeKey(items, '/learn/course')).toBe('subjects');
    expect(activeKey(items, '/learn/subjects/class-12')).toBe('subjects');
  });

  test('Subjects opens the Subject Library, never a single subject', () => {
    expect(items.find((i) => i.key === 'subjects')?.href).toBe('/learn/subjects');
  });
});

describe('the teacher menu', () => {
  test('gives teachers clean primary tabs and groups secondary tools under More', () => {
    const sample = navFor('teacher', true);
    expect(sample.filter((i) => !i.group).map((i) => i.label)).toEqual(['Home', 'Classes', 'Study Squads', 'Assignments', 'Messages', 'Library', 'Schedule', 'Students']);
    expect(navFor('teacher', false).some((i) => i.key === 'study-squads')).toBe(true);
    expect([...new Set(sample.filter((i) => i.group).map((i) => i.group))]).toEqual(['More']);
    expect(tabBar(sample).tabs.map((i) => i.short ?? i.label)).toEqual(['Home', 'Classes', 'Assignments', 'Messages']);
    expect(tabBar(navFor('teacher', false)).tabs.map((i) => i.short ?? i.label)).toEqual(['Home', 'Classes', 'Assignments', 'Messages']);
    expect(activeKey(sample, '/learners/14')).toBe('learners-heatmap');
  });

  test("lights Students on a learner's own page but not on /learners, which is a public page (audit D-05)", () => {
    const sample = navFor('teacher', true);
    expect(activeKey(sample, '/learners/14')).toBe('learners-heatmap');
    expect(activeKey(sample, '/learners/14/progress')).toBe('learners-heatmap');
    expect(activeKey(sample, '/learners')).toBeUndefined();
  });
});

describe('where the menu goes', () => {
  test('phones and narrow windows get the bottom tabs; an installed app on a computer gets the sidebar; a browser tab gets the top bar', () => {
    expect(navMode({ os: 'ios', width: 390, installed: false })).toBe('tabs');
    expect(navMode({ os: 'web', width: 800, installed: true })).toBe('tabs');
    expect(navMode({ os: 'web', width: 1440, installed: true })).toBe('sidebar');
    expect(navMode({ os: 'web', width: 1440, installed: false })).toBe('topbar');
    expect(navMode({ os: 'ios', width: 1180, installed: false })).toBe('sidebar');
  });

  test('the top bar shows as many main pages as fit, and More holds the rest and the extras', () => {
    const items = navFor('learner', true);
    const { tabs, more } = topBarSplit(items, 7, topBarMax('learner'));
    expect(tabs.map((i) => i.key)).toEqual(['home', 'plan', 'subjects', 'video-lessons', 'lessons', 'assignments']);
    expect(more.slice(0, 5).map((i) => i.key)).toEqual(['library', 'schools', 'exams-registration', 'discover-schools', 'my-applications']);
    expect(tabs.length + more.length).toBe(items.length);
    expect(topBarSplit(items, 99).tabs.map((i) => i.key)).not.toContain('explore');
  });

  test('however wide the window, the top bar shows at most seven pages before More', () => {
    expect(topBarSplit(navFor('teacher', true), 99).tabs).toHaveLength(TOP_BAR_MAX);
    expect(TOP_BAR_MAX).toBe(7);
    // The place Progress left in the learner's stays empty (Edwin, 1 Jan 2027).
    expect(topBarSplit(navFor('learner', true), 99, topBarMax('learner')).tabs.map((i) => i.key)).toEqual(['home', 'plan', 'subjects', 'video-lessons', 'lessons', 'assignments']);
    expect(topBarMax('teacher')).toBe(TOP_BAR_MAX);
  });
});

describe('role-filtered menus', () => {
  test('items and sections the role may not open are left out', () => {
    const items = navFor('learner', true);
    const out = onlyAllowed(items, (href) => !href.startsWith('/learn/library') && !href.startsWith('/learn/careers'));
    expect(out.map((i) => i.key)).not.toContain('library');
    expect(sectionsOf(out, 'plan').map((s) => s.key)).toEqual(['plan', 'progress']);
    expect(items.find((i) => i.key === 'library')).toBeDefined();
  });
});

describe('deployment menus', () => {
  // A route file that still shows "Coming soon" in a deployment build (no sample data).
  /// <reference types="node" />
  const fs = jest.requireActual<typeof import('fs')>('fs');
  const path = jest.requireActual<typeof import('path')>('path');
  const APP = path.resolve(__dirname, '../app');
  const routeFile = (href: string): string | null => {
    const clean = href.split('?')[0].replace(/\/$/, '') || '/';
    const rel = clean === '/' ? 'index' : clean.slice(1);
    for (const dir of [path.join(APP, '(app)'), APP]) {
      for (const f of [`${rel}.tsx`, `${rel}/index.tsx`]) if (fs.existsSync(path.join(dir, f))) return path.join(dir, f);
    }
    return null;
  };
  // It shows PreviewScreen and has no real-data page to show instead (`design ? <Design /> : <LiveX />`).
  const comingSoon = (file: string) => {
    const text = fs.readFileSync(file, 'utf8');
    return /<PreviewScreen\b/.test(text) && !/:\s*<Live[A-Z]\w*/.test(text);
  };

  test.each(PORTALS)('every %s menu item in a deployment build opens a working page, never "Coming soon"', (portal) => {
    const items = navFor(portal, false).flatMap((i) => [i, ...(i.sections ?? [])]);
    const previews = items.filter((i) => {
      const file = routeFile(i.href);
      return file !== null && comingSoon(file);
    });
    expect(previews.map((i) => `${i.label} (${i.href})`)).toEqual([]);
  });
});

describe('the teacher menu in a workspace', () => {
  const keys = (workspace: string | null) => forWorkspace(navFor('teacher', true), workspace).map((i) => i.key);

  it('keeps the personal commercial tools in the independent tutor workspace', () => {
    expect(keys('personal')).toEqual(expect.arrayContaining(['storefront', 'earnings']));
  });

  it("leaves them out of a school's workspace, where the school runs the business side", () => {
    expect(keys('7')).not.toContain('storefront');
    expect(keys('7')).not.toContain('earnings');
    expect(keys('7')).toEqual(expect.arrayContaining(['home', 'lessons', 'grading', 'library']));
  });

  it('shows everything before a workspace is chosen, as before', () => {
    expect(keys(null)).toEqual(navFor('teacher', true).map((i) => i.key));
  });
});

describe("the teacher menu follows what the teacher's roles at the chosen school carry", () => {
  const ALL = ['classes.read', 'attendance.record', 'assignments.grade', 'learners.read', 'live.host', 'resources.author'];
  const keys = (workspace: string | null, caps: readonly string[] | null) =>
    forWorkspace(navFor('teacher', true), workspace, caps).map((i) => i.key);

  it("a class's own teacher keeps the whole school menu, so the approved design is unchanged", () => {
    expect(keys('7', ALL)).toEqual(keys('7', null));
  });

  it('a counsellor sees Students but not Classes, Assignments, Attendance or the authoring tools', () => {
    const shown = keys('7', ['learners.read']);
    expect(shown).toEqual(expect.arrayContaining(['home', 'learners-heatmap', 'messages', 'library']));
    for (const hidden of ['lessons', 'grading', 'attendance-register', 'course-editor', 'studio', 'shorts-creator', 'host']) {
      expect(shown).not.toContain(hidden);
    }
  });

  it('staff who teach nothing there keep only the shared pages', () => {
    expect(keys('7', [])).toEqual(expect.arrayContaining(['home', 'messages', 'library', 'curriculum']));
    expect(keys('7', [])).not.toContain('grading');
  });

  it('capabilities never narrow the personal workspace, nor a menu not chosen yet', () => {
    expect(keys('personal', [])).toEqual(keys('personal', null));
    expect(keys(null, [])).toEqual(keys(null, null));
  });
});

describe("the teacher designs' own menus keep personal commerce out of a school's workspace", () => {
  it('hides Storefront and Earnings links (and the storefront pages behind Published Subjects) in a school', () => {
    expect(hiddenInWorkspace('/teach/storefront', '7')).toBe(true);
    expect(hiddenInWorkspace('/teach/earnings', '7')).toBe(true);
    expect(hiddenInWorkspace('/teach/library', '7')).toBe(false);
    expect(hiddenInWorkspace('analytics', '7')).toBe(false);
  });

  it('keeps them for independent tutoring and before a workspace is chosen', () => {
    expect(hiddenInWorkspace('/teach/storefront', 'personal')).toBe(false);
    expect(hiddenInWorkspace('/teach/earnings', null)).toBe(false);
  });
});

describe('isLearnerAccount', () => {
  it('is true only for a learner, so other accounts never ask for learner contexts (the API answers them 403)', () => {
    expect(isLearnerAccount(person('student'))).toBe(true);
    expect(isLearnerAccount(person('parent', [], 2))).toBe(false);
    expect(isLearnerAccount(person('teacher'))).toBe(false);
    expect(isLearnerAccount(null)).toBe(false);
  });
});
