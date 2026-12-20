import fs from 'node:fs';
import path from 'node:path';

import {
  activeKey,
  forWorkspace,
  hiddenInWorkspace,
  navFor,
  tabBar,
} from '@/lib/navigation';

import {
  DEFAULT_GROW_NAV,
  TEACHER_CALENDAR_TABS,
  TEACHER_LIVE_TABS,
  TEACHER_MAIN_NAV,
  TEACHER_TOP_TABS,
} from './TeacherFrame';
import { TEACHER_PHONE_TABS } from './TeacherTabBar';

const APP_DIR = path.resolve(__dirname, '../../../app/(app)');
const TEACH_APP_DIR = path.join(APP_DIR, 'teach');

/** Static sub-routes under /teach/* that open from parent pages and light their owner via `also`. */
const SUB_ROUTES = new Set([
  '/teach/assignments/new',
  '/teach/grading',
  '/teach/new-session',
]);

function stripQuery(href: string): string {
  return href.split(/[?#]/, 1)[0];
}

function routeFileExists(href: string): boolean {
  if (href === 'analytics') return true;
  const clean = stripQuery(href).replace(/^\//, '');
  if (!clean) return fs.existsSync(path.join(APP_DIR, 'index.tsx'));
  return (
    fs.existsSync(path.join(APP_DIR, `${clean}.tsx`)) ||
    fs.existsSync(path.join(APP_DIR, clean, 'index.tsx'))
  );
}

function discoverStaticTeachRoutes(dir: string, prefix = '/teach'): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('[')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...discoverStaticTeachRoutes(full, `${prefix}/${entry.name}`));
    } else if (entry.name.endsWith('.tsx')) {
      const stem = entry.name.replace(/\.tsx$/, '');
      const route = stem === 'index' ? prefix : `${prefix}/${stem}`;
      if (!SUB_ROUTES.has(route)) out.push(route);
    }
  }
  return out.sort();
}

describe('Teacher sidebar, top bar, phone tab, and capability navigation consistency', () => {
  it('links every MENUS.teacher, TeacherFrame, and TeacherTabBar item to a real route', () => {
    const liveItems = navFor('teacher', false);
    const mockItems = navFor('teacher', true);

    for (const [source, list] of [
      ['MENUS.teacher (live)', liveItems.map((i) => ({ label: i.label, href: i.href }))],
      ['MENUS.teacher (mock)', mockItems.map((i) => ({ label: i.label, href: i.href }))],
      ['TEACHER_TOP_TABS', TEACHER_TOP_TABS.map((i) => ({ label: i.label, href: String(i.go) }))],
      ['TEACHER_CALENDAR_TABS', TEACHER_CALENDAR_TABS.map((i) => ({ label: i.label, href: String(i.go) }))],
      ['TEACHER_LIVE_TABS', TEACHER_LIVE_TABS.map((i) => ({ label: i.label, href: String(i.go) }))],
      ['TEACHER_MAIN_NAV', TEACHER_MAIN_NAV.map((i) => ({ label: i.label, href: String(i.go) }))],
      ['DEFAULT_GROW_NAV', DEFAULT_GROW_NAV.map((i) => ({ label: i.label, href: String(i.go) }))],
      ['TEACHER_PHONE_TABS', TEACHER_PHONE_TABS.map((i) => ({ label: i.label, href: String(i.href) }))],
    ] as const) {
      const broken = list.filter((i) => !routeFileExists(i.href)).map((i) => `${source}: ${i.label} -> ${i.href}`);
      expect(broken).toEqual([]);
    }
  });

  it('reaches every static /teach/* page from live MENUS.teacher and highlights every route and sub-route via activeKey', () => {
    const discovered = discoverStaticTeachRoutes(TEACH_APP_DIR);
    const liveMenu = navFor('teacher', false);
    const liveHrefs = new Set(liveMenu.map((i) => stripQuery(i.href)));

    for (const page of discovered) {
      expect(liveHrefs.has(page)).toBe(true);
      expect(activeKey(liveMenu, page)).toBeTruthy();
    }
    for (const sub of SUB_ROUTES) {
      expect(activeKey(liveMenu, sub)).toBeTruthy();
    }
  });

  it('enforces one owner per page in MENUS.teacher with unique keys, unique hrefs, and 4 phone tabs + More', () => {
    const liveMenu = navFor('teacher', false);
    const keys = liveMenu.map((i) => i.key);
    const hrefs = liveMenu.map((i) => stripQuery(i.href));
    expect(new Set(keys).size).toBe(keys.length);
    expect(new Set(hrefs).size).toBe(hrefs.length);

    for (const item of liveMenu) {
      expect(activeKey(liveMenu, stripQuery(item.href))).toBe(item.key);
    }

    const bar = tabBar(liveMenu);
    expect(bar.tabs.map((t) => t.short ?? t.label)).toEqual(['Home', 'Classes', 'Assignments', 'Messages']);
    expect(bar.more).toBe(true);
  });

  it('aligns TeacherFrame hiddenInWorkspace with forWorkspace across personal, school, and restricted-capability roles', () => {
    // Personal / unchosen workspace keeps personal commercial tools and teaching tools visible.
    for (const item of [...TEACHER_TOP_TABS, ...TEACHER_MAIN_NAV, ...DEFAULT_GROW_NAV]) {
      expect(hiddenInWorkspace(String(item.go), null, null)).toBe(false);
      expect(hiddenInWorkspace(String(item.go), 'personal', null)).toBe(false);
    }

    // In a school workspace (even before capabilities load), personal commercial tools are hidden.
    expect(hiddenInWorkspace('/teach/storefront', '42', null)).toBe(true);
    expect(hiddenInWorkspace('/teach/storefront?section=promotions', '42', null)).toBe(true);
    expect(hiddenInWorkspace('/teach/storefront?section=reviews', '42', null)).toBe(true);
    expect(hiddenInWorkspace('/teach/storefront?section=settings', '42', null)).toBe(true);
    expect(hiddenInWorkspace('/teach/earnings', '42', null)).toBe(true);
    expect(hiddenInWorkspace('/teach/class-spaces', '42', null)).toBe(false);

    // In a school workspace with no teaching capabilities (e.g., librarian), capability-gated links hide too.
    const librarianCaps: readonly string[] = [];
    expect(hiddenInWorkspace('/teach/class-spaces', '42', librarianCaps)).toBe(true);
    expect(hiddenInWorkspace('/teach/learners', '42', librarianCaps)).toBe(true);
    expect(hiddenInWorkspace('analytics', '42', librarianCaps)).toBe(true);
    expect(hiddenInWorkspace('/teach/assignments', '42', librarianCaps)).toBe(true);
    expect(hiddenInWorkspace('/teach/host', '42', librarianCaps)).toBe(true);
    expect(hiddenInWorkspace('/teach/studio', '42', librarianCaps)).toBe(true);
    // Universal staff pages remain visible.
    expect(hiddenInWorkspace('/', '42', librarianCaps)).toBe(false);
    expect(hiddenInWorkspace('/teach/library', '42', librarianCaps)).toBe(false);
    expect(hiddenInWorkspace('/teach/calendar', '42', librarianCaps)).toBe(false);
    expect(hiddenInWorkspace('/teach/verification', '42', librarianCaps)).toBe(false);

    // Partial capability role (e.g., classes + grading only) matches forWorkspace identically.
    const partialCaps = ['classes.read', 'assignments.grade'];
    const scopedMenu = forWorkspace(navFor('teacher', false), '42', partialCaps);
    const allowedHrefs = new Set(scopedMenu.map((i) => i.href));
    for (const item of navFor('teacher', false)) {
      expect(hiddenInWorkspace(item.href, '42', partialCaps)).toBe(!allowedHrefs.has(item.href));
    }
  });
});
