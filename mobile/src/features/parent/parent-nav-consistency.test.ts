import fs from 'node:fs';
import path from 'node:path';

import { PARENT_NAV, portalTabsFor } from '@/features/portal/PortalFrame';
import { activeKey, navFor } from '@/lib/navigation';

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
