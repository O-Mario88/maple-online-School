import fs from 'node:fs';
import path from 'node:path';

import type { NavGroup } from '@/features/command/kit/CommandFrame';
import { portalTabsFor } from '@/features/portal/PortalFrame';
import { ACADEMICS_NAV } from '@/features/school/academics/academicsShape';
import { BOOKS_NAV } from '@/features/school/accounting/BooksFrame';
import { ADMIN_NAV } from '@/features/school/kit/AdminKit';
import { canOpen, type Who } from '@/lib/access/roles';
import { isLiveDesign } from '@/lib/live-designs';
import { navFor } from '@/lib/navigation';
import { ownFrame } from '@/lib/portal-frame';
import { school } from '@/mock/portal';
import { accounting } from '@/mock/school-admin';

const APP_DIR = path.resolve(__dirname, '../../../app/(app)');
const ADMIN_APP_DIR = path.join(APP_DIR, 'admin');
const SCHOOL_FEATURE_DIR = path.resolve(__dirname, '..');

const REDIRECT_ONLY_ROUTES = new Set(['/admin/accounting', '/admin/community']);

const ALL_SCHOOL_PAGES = [
  '/',
  '/admin/academics',
  '/admin/admissions',
  '/admin/attendance',
  '/admin/finance/accounting',
  '/admin/finance/chart-of-accounts',
  '/admin/finance/fees',
  '/admin/finance/journal-entries',
  '/admin/finance/ledger',
  '/admin/growth',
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
    expect(discoveredAdmin).toEqual(expectedAdmin);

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

  it('matches every AdminDesk active and BooksDesk sub prop to an actual sidebar item', () => {
    const adminLabels = new Set(ADMIN_NAV.map((i) => i.label));
    const booksChildren = new Set((BOOKS_NAV.find((g) => g.label === 'Accounting')?.children ?? []).map((c) => c.label));
    const mismatches: string[] = [];

    for (const file of walkTsx(SCHOOL_FEATURE_DIR)) {
      const src = fs.readFileSync(file, 'utf8');
      for (const m of src.matchAll(/<AdminDesk\b[^>]*>/g)) {
        const active = m[0].match(/\bactive="([^"]+)"/)?.[1];
        if (!active || !adminLabels.has(active)) {
          mismatches.push(`${path.basename(file)}: unknown AdminDesk active="${active ?? ''}"`);
        }
      }
      for (const m of src.matchAll(/<BooksDesk\b[^>]*>/g)) {
        const sub = m[0].match(/\bsub="([^"]+)"/)?.[1];
        if (!sub || !booksChildren.has(sub)) {
          mismatches.push(`${path.basename(file)}: unknown BooksDesk sub="${sub ?? ''}"`);
        }
      }
    }

    expect(mismatches).toEqual([]);
  });

  it('gives every School Admin phone tab bar entry a valid route', () => {
    for (const page of ALL_SCHOOL_PAGES) {
      const tabs = portalTabsFor('school', page) ?? [];
      expect(tabs.length).toBeGreaterThan(0);
      for (const tab of tabs) {
        expect(routeFileExists(tab.href)).toBe(true);
      }
    }
  });

  it('deep-links every BOOKS_NAV accounting tab to a real AccountingDesk tab and respects Bursar/Accountant role boundaries', () => {
    const validTabs = new Set<string>(accounting.tabs);
    for (const link of collectGroupLinks(BOOKS_NAV)) {
      if (!link.href?.includes('?tab=')) continue;
      const tab = decodeURIComponent(link.href.split('?tab=')[1] ?? '');
      expect(validTabs.has(tab)).toBe(true);
    }

    const bursar: Who = { portals: ['school', 'teacher'], schoolRoles: ['registrar'], institution: false };
    const financePages = [
      '/admin/finance/fees',
      '/admin/finance/ledger',
      '/admin/finance/accounting',
      '/admin/finance/accounting?tab=Accounts%20Payable',
      '/admin/finance/accounting?tab=Bank%20Reconciliation',
      '/admin/finance/accounting?tab=Financial%20Reports',
      '/admin/finance/chart-of-accounts',
      '/admin/finance/journal-entries',
      '/admin/subscription',
    ];
    for (const page of financePages) {
      expect(canOpen(page, bursar)).toBe(true);
    }
    for (const leaderOnly of ['/admin/settings', '/admin/onboarding', '/admin/growth', '/admin/school-profile', '/network/school']) {
      expect(canOpen(leaderOnly, bursar)).toBe(false);
    }
  });
});
