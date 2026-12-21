import fs from 'node:fs';
import path from 'node:path';

import type { NavGroup } from '@/features/command/kit/CommandFrame';
import { portalTabsFor, offeredTabs } from '@/features/portal/PortalFrame';
import { ACADEMICS_NAV } from '@/features/school/academics/academicsShape';
import { BOOKS_NAV } from '@/features/school/accounting/BooksFrame';
import { ADMIN_NAV } from '@/features/school/kit/AdminKit';
import { resolveActiveSchoolItem } from '@/features/school/navigation/school-navigation';
import { canOpen, type Who } from '@/lib/access/roles';
import { isLiveDesign } from '@/lib/live-designs';
import { navFor } from '@/lib/navigation';
import { SPACE_FRAMES } from '@/lib/network/frames';
import { ownFrame } from '@/lib/portal-frame';
import { school } from '@/mock/portal';

const APP_DIR = path.resolve(__dirname, '../../../app/(app)');
const ADMIN_APP_DIR = path.join(APP_DIR, 'admin');
const SCHOOL_FEATURE_DIR = path.resolve(__dirname, '..');

const REDIRECT_ONLY_ROUTES = new Set(['/admin/accounting', '/admin/community']);

/**
 * Built pages the school menu doesn't list yet: Edwin approves each visible menu change first
 * (docs/navigation-standard.md). A page leaves this set when its menu item is approved.
 */
const AWAITING_MENU_APPROVAL = new Set(['/admin/exam-applications', '/admin/exam-visits', '/admin/recruitment', '/admin/school-prospectus']);

const ALL_SCHOOL_PAGES = [
  '/',
  '/admin/academics',
  '/admin/admissions',
  '/admin/attendance',
  '/admin/counselling',
  '/admin/finance/accounting',
  '/admin/finance/chart-of-accounts',
  '/admin/finance/expenses',
  '/admin/finance/fees',
  '/admin/finance/journal-entries',
  '/admin/finance/ledger',
  '/admin/finance/payroll',
  '/admin/finance/vendors',
  '/admin/growth',
  '/admin/lessons',
  '/admin/library',
  '/admin/onboarding',
  '/admin/report-cards',
  '/admin/rosters',
  '/admin/scan',
  '/admin/school-profile',
  '/admin/settings',
  '/admin/subscription',
  '/admin/timetable',
  '/network/school',
  '/messages',
] as const;

function stripQuery(href: string): string {
  return href.split(/[?#]/, 1)[0];
}

function routeFileExists(href: string): boolean {
  const clean = stripQuery(href).replace(/^\//, '');
  if (!clean) return fs.existsSync(path.join(APP_DIR, 'index.tsx'));
  return (
    fs.existsSync(path.join(APP_DIR, `${clean}.tsx`)) ||
    fs.existsSync(path.join(APP_DIR, clean, 'index.tsx'))
  );
}

function collectGroupLinks(nav: readonly NavGroup[]): { label: string; href?: string }[] {
  const out: { label: string; href?: string }[] = [];
  for (const g of nav) {
    if (!g.children?.length) {
      out.push({ label: g.label, href: g.href });
    } else {
      for (const c of g.children) {
        out.push({ label: `${g.label} › ${c.label}`, href: c.href });
      }
    }
  }
  return out;
}

function walkTsx(dir: string, acc: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkTsx(full, acc);
    else if (/\.tsx?$/.test(entry.name) && !entry.name.includes('.test.')) acc.push(full);
  }
  return acc;
}

function discoverAdminRoutes(dir: string, prefix = '/admin'): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...discoverAdminRoutes(full, `${prefix}/${entry.name}`));
    } else if (entry.name.endsWith('.tsx')) {
      const stem = entry.name.replace(/\.tsx$/, '');
      const route = stem === 'index' ? prefix : `${prefix}/${stem}`;
      if (!REDIRECT_ONLY_ROUTES.has(route)) out.push(route);
    }
  }
  return out.sort();
}

describe('School Admin sidebar navigation consistency', () => {
  it('gives every item in ADMIN_NAV, BOOKS_NAV, ACADEMICS_NAV, and onboarding.nav a valid route href', () => {
    for (const [name, nav] of [
      ['ADMIN_NAV', ADMIN_NAV],
      ['ACADEMICS_NAV', ACADEMICS_NAV],
      ['school.onboarding.nav', school.onboarding.nav],
    ] as const) {
      const missing = nav.filter((n) => !n.href).map((n) => `${name}: ${n.label}`);
      expect(missing).toEqual([]);
      const broken = nav.filter((n) => n.href && !routeFileExists(n.href)).map((n) => `${name}: ${n.label} -> ${n.href}`);
      expect(broken).toEqual([]);
    }

    const booksLinks = collectGroupLinks(BOOKS_NAV);
    expect(booksLinks.filter((l) => !l.href)).toEqual([]);
    expect(booksLinks.filter((l) => l.href && !routeFileExists(l.href))).toEqual([]);
  });

  it('reaches every School Admin route from ADMIN_NAV, BOOKS_NAV, ACADEMICS_NAV, and live AppShell school nav', () => {
    const discoveredAdmin = discoverAdminRoutes(ADMIN_APP_DIR);
    const expectedAdmin = ALL_SCHOOL_PAGES.filter((p) => p.startsWith('/admin/')).sort();
    expect(discoveredAdmin.filter((p) => !AWAITING_MENU_APPROVAL.has(p))).toEqual(expectedAdmin);

    const adminHrefs = new Set(ADMIN_NAV.map((i) => stripQuery(i.href)));
    const booksHrefs = new Set(collectGroupLinks(BOOKS_NAV).map((l) => (l.href ? stripQuery(l.href) : undefined)));
    const academicsHrefs = new Set(ACADEMICS_NAV.map((i) => stripQuery(i.href)));
    const shellHrefs = new Set(navFor('school', false).map((i) => stripQuery(i.href)));

    for (const page of ALL_SCHOOL_PAGES) {
      expect(adminHrefs.has(page)).toBe(true);
      expect(booksHrefs.has(page)).toBe(true);
      expect(academicsHrefs.has(page)).toBe(true);
      expect(shellHrefs.has(page)).toBe(true);
    }

    for (const page of ['/admin/academics', '/admin/finance/fees', '/admin/rosters', '/admin/settings']) {
      expect(isLiveDesign(page, 'school')).toBe(true);
      expect(ownFrame('school', page)).toBe('school');
    }
    expect(isLiveDesign('/', 'school')).toBe(true);
    expect(ownFrame('school', '/')).toBe('school');
  });

  it('matches every AdminDesk active and BooksDesk sub prop via the authoritative school resolver', () => {
    const mismatches: string[] = [];

    for (const file of walkTsx(SCHOOL_FEATURE_DIR)) {
      const src = fs.readFileSync(file, 'utf8');
      for (const m of src.matchAll(/<AdminDesk\b[^>]*>/g)) {
        if (/\bactive=\{/.test(m[0])) continue;
        const active = m[0].match(/\bactive="([^"]+)"/)?.[1];
        if (!active || !resolveActiveSchoolItem(null, active)) {
          mismatches.push(`${path.basename(file)}: unknown AdminDesk active="${active ?? ''}"`);
        }
      }
      for (const m of src.matchAll(/<BooksDesk\b[^>]*>/g)) {
        if (/\bsub=\{/.test(m[0])) continue;
        const sub = m[0].match(/\bsub="([^"]+)"/)?.[1];
        if (!sub || !resolveActiveSchoolItem(null, 'Accounting', sub)) {
          mismatches.push(`${path.basename(file)}: unknown BooksDesk sub="${sub ?? ''}"`);
        }
      }
    }

    expect(mismatches).toEqual([]);
  });

  it('gives every School Admin phone tab bar entry a valid route and fixes Settings More and Accounting Books routing', () => {
    for (const page of ALL_SCHOOL_PAGES) {
      const tabs = portalTabsFor('school', page) ?? [];
      expect(tabs.length).toBeGreaterThan(0);
      for (const tab of tabs) {
        expect(routeFileExists(tab.href)).toBe(true);
      }
    }

    const settingsTabs = portalTabsFor('school', '/admin/settings') ?? [];
    const settingsMore = settingsTabs.find((t) => t.label === 'More');
    expect(settingsMore?.href).toBe('/more');

    for (const child of ['/admin/finance/chart-of-accounts', '/admin/finance/journal-entries']) {
      const tabs = portalTabsFor('school', child) ?? [];
      const booksTab = tabs.find((t) => t.label === 'Books');
      expect(booksTab?.href).toBe('/admin/finance/accounting');
    }
  });

  it('gives each School Admin menu one owner per page and no misleading shortcuts', () => {
    // Expenses, Vendors, and Payroll now have dedicated canonical pages under /admin/finance/*.
    const misleading = ['Students', 'Teachers', 'Classes', 'Reports', 'Accounts Receivable'];
    const booksLinks = collectGroupLinks(BOOKS_NAV).map((l) => ({ label: l.label.split(' › ').pop() ?? l.label, href: l.href ?? '' }));
    for (const [name, links] of [
      ['ADMIN_NAV', ADMIN_NAV.map((i) => ({ label: i.label, href: i.href }))],
      ['ACADEMICS_NAV', ACADEMICS_NAV.map((i) => ({ label: i.label, href: i.href }))],
      ['BOOKS_NAV', booksLinks],
    ] as const) {
      const hrefs = links.map((l) => stripQuery(l.href));
      expect({ name, dupes: hrefs.filter((h, i) => hrefs.indexOf(h) !== i) }).toEqual({ name, dupes: [] });
      expect({ name, misleading: links.filter((l) => misleading.includes(l.label)).map((l) => l.label) }).toEqual({ name, misleading: [] });
    }
  });

  it('draws the school accounting pages in the light school frame, never the dark Command one', () => {
    const src = fs.readFileSync(path.join(SCHOOL_FEATURE_DIR, 'accounting/BooksFrame.tsx'), 'utf8');
    expect(src).not.toMatch(/<CommandDesk\b/);
    expect(src).toMatch(/<SchoolDesk\b/);
  });

  it('labels each phone tab by the page it opens', () => {
    for (const page of ALL_SCHOOL_PAGES) {
      for (const tab of portalTabsFor('school', page) ?? []) {
        if (tab.href === '/admin/timetable') expect({ page, label: tab.label }).toEqual({ page, label: 'Timetable' });
      }
    }
  });

  it('keeps School Network navigation free of duplicate destinations with an explicit return link to School Dashboard', () => {
    const items = SPACE_FRAMES.school.nav.flatMap((g) => g.items);
    const hrefs = items.map((i) => i.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
    expect(items.some((i) => i.href === '/' && /School Dashboard/i.test(i.label))).toBe(true);
    expect(items.some((i) => i.key === 'profile' && /Public School Profile/i.test(i.label))).toBe(true);
  });

  it('enforces Bursar/Accountant role boundaries consistently across all School finance and leader routes', () => {
    const bursar: Who = { portals: ['school', 'teacher'], schoolRoles: ['registrar'], institution: false, seesFinances: true };
    const financePages = [
      '/admin/finance/fees',
      '/admin/finance/ledger',
      '/admin/finance/accounting',
      '/admin/finance/chart-of-accounts',
      '/admin/finance/journal-entries',
      '/admin/subscription',
    ];
    for (const page of financePages) {
      expect(canOpen(page, bursar)).toBe(true);
    }
    for (const leaderOnly of ['/admin/settings', '/admin/onboarding', '/admin/growth', '/network/school']) {
      expect(canOpen(leaderOnly, bursar)).toBe(false);
    }
  });

  it('offers on a phone only the tabs the account may open, and keeps Home and More for everyone', () => {
    const who = (portal: 'school' | 'parent', schoolRoles: string[], seesFinances: boolean): Who => ({ portals: [portal], schoolRoles, institution: false, seesFinances });
    const tabs = (portal: 'school' | 'parent', page: string, person: Who) =>
      offeredTabs(portalTabsFor(portal, page) ?? [], (path) => canOpen(path, person)).map((t) => t.href);
    const refused = tabs('school', '/admin/finance/fees', who('school', ['registrar'], false));
    expect(refused.some((href) => String(href).startsWith('/admin/finance/'))).toBe(false);
    expect(refused[0]).toBe('/');
    expect(refused[refused.length - 1]).toBe('/more');
    const designed = (portal: 'school' | 'parent', page: string) => (portalTabsFor(portal, page) ?? []).map((t) => t.href);
    expect(tabs('school', '/admin/finance/fees', who('school', ['headteacher'], true))).toEqual(designed('school', '/admin/finance/fees'));
    expect(tabs('parent', '/', who('parent', [], false))).toEqual(designed('parent', '/'));
  });
});
