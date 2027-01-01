import fs from 'node:fs';
import path from 'node:path';

import { PARENT_NAV, parentPhoneTabs, portalTabsFor } from '@/features/portal/PortalFrame';
import { activeKey, litTab, navFor, parentActiveLabel, parentHomeMenu, parentMenu, tabBar } from '@/lib/navigation';
import { parentHome } from '@/mock/family';

import { adaptParentHome, parentHomeNav, parentPage } from './home-data';

const APP_DIR = path.resolve(__dirname, '../../app/(app)');
const FAMILY_APP_DIR = path.join(APP_DIR, 'family');

const ALL_PARENT_PAGES = [
  '/',
  '/messages',
  '/fees',
  '/learn/live',
  '/learn/library',
  '/family/academics',
  '/family/approvals',
  '/family/attendance',
  '/family/settings',
] as const;

function routeFileExists(href: string): boolean {
  const clean = href.split(/[?#]/, 1)[0].replace(/^\//, '');
  if (!clean) return fs.existsSync(path.join(APP_DIR, 'index.tsx'));
  return (
    fs.existsSync(path.join(APP_DIR, `${clean}.tsx`)) ||
    fs.existsSync(path.join(APP_DIR, clean, 'index.tsx'))
  );
}

function discoverFamilyRoutes(): string[] {
  return fs
    .readdirSync(FAMILY_APP_DIR)
    .filter((f) => f.endsWith('.tsx'))
    .map((f) => `/family/${f.replace(/\.tsx$/, '')}`)
    .sort();
}

describe('Parent sidebar and phone tab navigation consistency', () => {
  it('links every PARENT_NAV, MENUS.parent, and parent phone tab item to a real route', () => {
    for (const [source, items] of [
      ['PARENT_NAV', PARENT_NAV],
      ['MENUS.parent (live)', navFor('parent', false)],
      ['MENUS.parent (mock)', navFor('parent', true)],
    ] as const) {
      const broken = items.filter((i) => !routeFileExists(i.href)).map((i) => `${source}: ${i.label} -> ${i.href}`);
      expect(broken).toEqual([]);
    }

    for (const page of ALL_PARENT_PAGES) {
      const tabs = portalTabsFor('parent', page) ?? [];
      expect(tabs.length).toBeGreaterThan(0);
      for (const tab of tabs) {
        expect(routeFileExists(tab.href)).toBe(true);
      }
    }
  });

  it('reaches every /family/* page from live MENUS.parent and PARENT_NAV', () => {
    const discovered = discoverFamilyRoutes();
    const liveMenu = navFor('parent', false);
    const parentSideHrefs = new Set(PARENT_NAV.map((i) => i.href));
    const liveMenuHrefs = new Set(liveMenu.map((i) => i.href));

    for (const page of discovered) {
      expect(parentSideHrefs.has(page)).toBe(true);
      expect(liveMenuHrefs.has(page)).toBe(true);
      expect(activeKey(liveMenu, page)).toBeTruthy();
    }
  });
});

describe('one parent menu (the parent navigation standard, 18 Dec 2026)', () => {
  const menu = navFor('parent', false);

  it('is the approved design’s sidebar, in its order, and the sidebar draws it', () => {
    const design = ['Home', 'Children', 'Academics', 'Messages', 'Calendar', 'Approvals', 'Fees', 'Library', 'Settings'];
    expect(menu.map((i) => i.label)).toEqual(design);
    expect(navFor('parent', true).map((i) => i.label)).toEqual(design);
    expect(PARENT_NAV.map((i) => [i.label, i.href, i.icon])).toEqual(menu.map((i) => [i.label, i.href, i.icon]));
  });

  it('gives every page one owner: Children opens Settings on its Children tab, and Settings owns the page', () => {
    const hrefs = menu.map((i) => i.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
    expect(menu.find((i) => i.label === 'Children')?.href).toBe('/family/settings?tab=children');
    expect(activeKey(menu, '/family/settings')).toBe(menu.find((i) => i.label === 'Settings')?.key);
    expect(activeKey(menu, '/family/attendance')).toBe(menu.find((i) => i.label === 'Calendar')?.key);
    expect(activeKey(menu, '/fees')).toBe(menu.find((i) => i.label === 'Fees')?.key);
  });

  it('puts the design’s phone tabs on the bar from the same menu, and lists the rest under More', () => {
    expect((portalTabsFor('parent', '/') ?? []).map((t) => [t.label, t.href])).toEqual([
      ['Home', '/'],
      ['Academics', '/family/academics'],
      ['Messages', '/messages'],
      ['Calendar', '/family/attendance'],
      ['More', '/more'],
    ]);
    const { tabs, more } = tabBar(menu);
    expect(more).toBe(true);
    expect(menu.filter((i) => !tabs.includes(i)).map((i) => i.label)).toEqual(['Children', 'Approvals', 'Fees', 'Library', 'Settings']);
  });
});

describe('the parent home’s own sidebar (the approved parent home design)', () => {
  const DESIGN = ['Home', 'Classes', 'Assignments', 'Tests & Quizzes', 'Projects', 'Progress', 'Results', 'Library', 'Live Classes', 'Live Tutoring', 'My Teachers', 'Messages', 'Settings'];
  const LEARNER_ONLY = ['/learn/assignments', '/learn/paper', '/learn/projects', '/learn/progress', '/learn/passport'];

  it('comes from the parent registry: the design build shows the whole design, with its sample counts', () => {
    expect(parentHomeMenu(true).map((i) => i.label)).toEqual(DESIGN);
    expect(parentHome.nav.map((n) => [n.label, n.href])).toEqual(parentHomeMenu(true).map((i) => [i.label, i.href]));
    expect(parentHome.nav.filter((n) => n.badge).map((n) => [n.label, n.badge])).toEqual([['Assignments', 3], ['Messages', 2]]);
  });

  it('in a real build opens only pages a parent can use, and leaves out Projects, which has no parent page yet', () => {
    const real = parentHomeMenu(false);
    expect(real.map((i) => i.label)).toEqual(DESIGN.filter((l) => l !== 'Projects'));
    expect(real.filter((i) => LEARNER_ONLY.includes(i.href.split('?')[0]))).toEqual([]);
    expect(Object.fromEntries(real.map((i) => [i.label, i.href]))).toMatchObject({
      Assignments: '/family/academics?tab=assignments',
      'Tests & Quizzes': '/family/academics?tab=grades',
      Progress: '/family/academics?tab=skill-tree',
      Results: '/family/academics?tab=report-cards',
    });
    for (const i of real) {
      expect(ALL_PARENT_PAGES as readonly string[]).toContain(i.href.split('?')[0]);
    }
  });

  it('opens the parent’s own page for every place the home’s cards point to', () => {
    const cards = [
      ...parentHome.quickLinks.map((q) => q.href),
      ...parentHome.childrenProfiles.flatMap((c) => [...c.upcomingActivities, ...c.recentWork].map((x) => x.href)),
      '/learn/progress',
      '/learn/explore',
      '/learn/assignments/a1/feedback',
    ].map(String);
    for (const page of cards.map(parentPage)) expect([...ALL_PARENT_PAGES, '/more'] as string[]).toContain(page.split('?')[0]);
    // The cards and the sidebar agree on where a child's work, tests and results are.
    const menu = Object.fromEntries(parentHomeMenu(false).map((i) => [i.label, i.href]));
    expect(parentPage('/learn/assignments')).toBe(menu.Assignments);
    expect(parentPage('/learn/paper')).toBe(menu['Tests & Quizzes']);
    expect(parentPage('/learn/passport')).toBe(menu.Results);
    expect(parentPage('/learn/assignments/a1/feedback')).toBe('/family/academics?tab=grades');
    expect(parentPage('/family/academics?tab=grades')).toBe('/family/academics?tab=grades');
  });

  it('shows the API’s counts and never the design’s sample figures', () => {
    const sample = { week_range: '', unread_notifications: 0, sidebar_books_art: '', hero_books_art: '', children_profiles: [] };
    expect(adaptParentHome(sample, 'http://api').nav.filter((n) => n.badge !== undefined)).toEqual([]);
    const counted = parentHomeNav(parentHomeMenu(false), { messages: 4, assignments: 0 });
    expect(counted.filter((n) => n.badge !== undefined).map((n) => [n.label, n.badge])).toEqual([['Assignments', 0], ['Messages', 4]]);
    expect(parentHomeNav(parentHomeMenu(false), undefined).filter((n) => n.badge !== undefined)).toEqual([]);
  });
});

describe('two parents, two menus (Edwin, 18 Dec 2026)', () => {
  // The school learner's parent pays the school; the independent learner's parent pays Maple.
  it('gives the school learner’s parent the 9-item sidebar, and the independent learner’s parent the navy 13-item one', () => {
    expect(parentMenu('school', false)).toEqual(navFor('parent', false));
    expect(parentMenu('independent', false)).toEqual(parentHomeMenu(false));
    // Until the API names the chosen child, and in the design build, the pages keep the sidebar they were drawn with.
    expect(parentMenu(undefined, true)).toEqual(navFor('parent', true));
  });

  it('keeps the school’s own pages (fees, attendance, approvals) out of the independent parent’s menu', () => {
    const hrefs = parentMenu('independent', false).map((i) => i.href.split('?')[0]);
    for (const school of ['/fees', '/family/attendance', '/family/approvals']) expect(hrefs).not.toContain(school);
    expect(parentMenu('school', false).map((i) => i.href)).toEqual(expect.arrayContaining(['/fees', '/family/attendance']));
  });

  it('gives each parent a phone bar from their own menu, with More', () => {
    expect(parentPhoneTabs('school').map((t) => t.label)).toEqual(['Home', 'Academics', 'Messages', 'Calendar', 'More']);
    expect(parentPhoneTabs('independent').map((t) => t.label)).toEqual(['Home', 'Classes', 'Assignments', 'Messages', 'More']);
    expect(parentPhoneTabs(undefined)).toEqual(portalTabsFor('parent', '/'));
    expect(portalTabsFor('parent', '/', 'independent')).toEqual(parentPhoneTabs('independent'));
  });

  it('draws the school parent’s menu in the parent home’s own sidebar too, with the unread count on Messages', () => {
    const nav = parentHomeNav(parentMenu('school', false), { messages: 5, assignments: 2 });
    expect(nav.map((n) => n.label)).toEqual(navFor('parent', false).map((i) => i.label));
    expect(nav.find((n) => n.label === 'Messages')?.badge).toBe(5);
    expect(nav.filter((n) => n.badge !== undefined)).toHaveLength(1);
  });

  it('lights the page’s own item, or for the independent parent the item that opens this page and tab', () => {
    const school = parentMenu('school', false);
    const independent = parentMenu('independent', false);
    expect(parentActiveLabel(school, 'Academics', '/family/academics', 'grades')).toBe('Academics');
    expect(parentActiveLabel(independent, 'Academics', '/family/academics', 'grades')).toBe('Tests & Quizzes');
    expect(parentActiveLabel(independent, 'Academics', '/family/academics', undefined)).toBe('Assignments');
    expect(parentActiveLabel(independent, 'Messages', '/messages', undefined)).toBe('Messages');
    expect(parentActiveLabel(independent, 'Settings', '/family/settings', undefined)).toBe('Settings');
    expect(parentActiveLabel(independent, 'Fees', '/fees', undefined)).toBe('');
  });
});

describe("the phone's bottom bar", () => {
  const bar = (...hrefs: string[]) => [...hrefs, '/more'].map((href) => ({ href }));
  const independent = parentMenu('independent', false);
  const ofIndependent = bar('/', '/learn/live', '/family/academics?tab=assignments', '/messages');
  const school = parentMenu('school', false);
  const ofSchool = bar('/', '/family/academics', '/messages', '/family/attendance');

  it('lights the tab of the page on screen', () => {
    expect(litTab(ofIndependent, independent, '/family/academics', 'assignments')).toBe('/family/academics?tab=assignments');
    expect(litTab(ofIndependent, independent, '/messages', 'teachers')).toBe('/messages');
    expect(litTab(ofSchool, school, '/family/academics', 'grades')).toBe('/family/academics');
    expect(litTab(ofSchool, school, '/', undefined)).toBe('/');
  });

  it('lights the page a deeper one sits under', () => {
    expect(litTab(ofSchool, school, '/family/academics/week', undefined)).toBe('/family/academics');
  });

  it('lights More for a page More holds', () => {
    expect(litTab(ofSchool, school, '/family/settings', undefined)).toBe('/more');
    expect(litTab(ofSchool, school, '/fees', undefined)).toBe('/more');
    expect(litTab(ofIndependent, independent, '/family/academics', 'grades')).toBe('/more');
  });

  it('lights nothing for a page no menu lists', () => {
    expect(litTab(ofSchool, school, '/inbox', undefined)).toBeUndefined();
  });
});
