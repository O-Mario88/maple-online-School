import fs from 'node:fs';
import path from 'node:path';

import { PARENT_NAV, portalTabsFor } from '@/features/portal/PortalFrame';
import { activeKey, navFor, parentHomeMenu, tabBar } from '@/lib/navigation';
import { parentHome } from '@/mock/family';

import { adaptParentHome, parentHomeNav } from './home-data';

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

  it('shows the API’s counts and never the design’s sample figures', () => {
    const sample = { week_range: '', unread_notifications: 0, sidebar_books_art: '', hero_books_art: '', children_profiles: [] };
    expect(adaptParentHome(sample, 'http://api').nav.filter((n) => n.badge !== undefined)).toEqual([]);
    const counted = parentHomeNav(parentHomeMenu(false), { messages: 4, assignments: 0 });
    expect(counted.filter((n) => n.badge !== undefined).map((n) => [n.label, n.badge])).toEqual([['Assignments', 0], ['Messages', 4]]);
    expect(parentHomeNav(parentHomeMenu(false), undefined).filter((n) => n.badge !== undefined)).toEqual([]);
  });
});
