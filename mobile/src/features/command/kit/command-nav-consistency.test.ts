import fs from 'node:fs';
import path from 'node:path';

import { FIN_NAV } from '@/features/command/finance/FinKit';
import { CMD_NAV, commandTabs, type NavGroup } from '@/features/command/kit/CommandFrame';
import { isLiveDesign } from '@/lib/live-designs';
import { navFor } from '@/lib/navigation';
import { ownFrame } from '@/lib/portal-frame';

const APP_DIR = path.resolve(__dirname, '../../../app/(app)');
const COMMAND_APP_DIR = path.join(APP_DIR, 'command');
const COMMAND_FEATURE_DIR = path.resolve(__dirname, '..');

const REDIRECT_ONLY_ROUTES = new Set(['/command/payouts', '/command/revenue']);

const ALL_COMMAND_PAGES = [
  '/command/overview',
  '/command/institutions',
  '/command/curricula',
  '/command/alignment',
  '/command/ops',
  '/command/security',
  '/command/security/audit-logs',
  '/command/security/data-requests',
  '/command/security/support',
  '/command/trust',
  '/command/trust-queue',
  '/command/communications',
  '/command/communications/announcements',
  '/command/communications/broadcasts',
  '/command/finance/revenue',
  '/command/finance/subscriptions',
  '/command/finance/transactions',
  '/command/finance/settlements',
  '/command/finance/receivables',
  '/command/finance/revenue-recognition',
  '/command/finance/contracts',
  '/command/finance/payouts',
  '/command/finance/teacher-payables',
  '/command/finance/invoices',
  '/command/finance/expenses',
  '/command/finance/payroll',
  '/command/finance/accounting',
  '/command/finance/forecast',
  '/command/finance/reports',
  '/command/finance/profitability',
  '/command/finance/integrations',
  '/command/finance/tax',
] as const;

function collectLinks(nav: readonly NavGroup[]): { label: string; href?: string }[] {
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

function routeFileExists(href: string): boolean {
  const clean = href.replace(/^\//, '');
  if (!clean) return fs.existsSync(path.join(APP_DIR, 'index.tsx'));
  return (
    fs.existsSync(path.join(APP_DIR, `${clean}.tsx`)) ||
    fs.existsSync(path.join(APP_DIR, clean, 'index.tsx'))
  );
}

function walkTsx(dir: string, acc: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkTsx(full, acc);
    else if (/\.tsx?$/.test(entry.name) && !entry.name.includes('.test.')) acc.push(full);
  }
  return acc;
}

function discoverCommandRoutes(dir: string, prefix = '/command'): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...discoverCommandRoutes(full, `${prefix}/${entry.name}`));
    } else if (entry.name.endsWith('.tsx')) {
      const stem = entry.name.replace(/\.tsx$/, '');
      const route = stem === 'index' ? prefix : `${prefix}/${stem}`;
      if (!REDIRECT_ONLY_ROUTES.has(route)) out.push(route);
    }
  }
  return out.sort();
}

describe('Platform Admin sidebar navigation consistency', () => {
  it('gives every item in CMD_NAV and FIN_NAV a valid route href', () => {
    for (const [name, nav] of [
      ['CMD_NAV', CMD_NAV],
      ['FIN_NAV', FIN_NAV],
    ] as const) {
      const links = collectLinks(nav);
      const missingHref = links.filter((l) => !l.href).map((l) => `${name}: ${l.label}`);
      expect(missingHref).toEqual([]);
      const brokenRoute = links.filter((l) => l.href && !routeFileExists(l.href)).map((l) => `${name}: ${l.label} -> ${l.href}`);
      expect(brokenRoute).toEqual([]);
    }
  });

  it('reaches every Maple Command route from CMD_NAV, FIN_NAV, live AppShell nav, and marks all as live designs', () => {
    const discovered = discoverCommandRoutes(COMMAND_APP_DIR);
    expect(discovered).toEqual([...ALL_COMMAND_PAGES].sort());

    const cmdHrefs = new Set(collectLinks(CMD_NAV).map((l) => l.href));
    const finHrefs = new Set(collectLinks(FIN_NAV).map((l) => l.href));
    const shellHrefs = new Set(navFor('command', false).map((i) => i.href));

    for (const page of discovered) {
      expect(cmdHrefs.has(page)).toBe(true);
      expect(finHrefs.has(page)).toBe(true);
      expect(shellHrefs.has(page)).toBe(true);
      expect(isLiveDesign(page, 'command')).toBe(true);
      expect(ownFrame('command', page)).toBe('school');
    }
    expect(isLiveDesign('/', 'command')).toBe(true);
    expect(ownFrame('command', '/')).toBe('school');
  });

  it('matches every CommandDesk active/sub and FinDesk sub prop to an actual sidebar item', () => {
    const cmdGroups = new Map(CMD_NAV.map((g) => [g.label, new Set((g.children ?? []).map((c) => c.label))]));
    const finChildren = new Set((FIN_NAV.find((g) => g.label === 'Finance')?.children ?? []).map((c) => c.label));
    const mismatches: string[] = [];

    for (const file of walkTsx(COMMAND_FEATURE_DIR)) {
      if (file.endsWith('FinKit.tsx')) continue;
      const src = fs.readFileSync(file, 'utf8');
      for (const m of src.matchAll(/<CommandDesk\b[^>]*>/g)) {
        const tag = m[0];
        const active = tag.match(/\bactive="([^"]+)"/)?.[1];
        const sub = tag.match(/\bsub="([^"]+)"/)?.[1];
        if (!active || !cmdGroups.has(active)) {
          mismatches.push(`${path.basename(file)}: unknown CommandDesk active="${active ?? ''}"`);
        } else if (sub && !cmdGroups.get(active)?.has(sub)) {
          mismatches.push(`${path.basename(file)}: unknown CommandDesk sub="${sub}" under active="${active}"`);
        }
      }
      for (const m of src.matchAll(/<FinDesk\b[^>]*>/g)) {
        const tag = m[0];
        const sub = tag.match(/\bsub="([^"]+)"/)?.[1];
        if (!sub || !finChildren.has(sub)) {
          mismatches.push(`${path.basename(file)}: unknown FinDesk sub="${sub ?? ''}"`);
        }
      }
    }

    expect(mismatches).toEqual([]);
  });

  it('gives every Command phone tab bar entry a valid route', () => {
    for (const page of ALL_COMMAND_PAGES) {
      for (const tab of commandTabs(page, false)) {
        expect(routeFileExists(tab.href)).toBe(true);
      }
    }
  });
});
