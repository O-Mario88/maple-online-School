/**
 * Single authoritative Institution Admin navigation registry.
 *
 * Shared across standard School Admin pages, Academics, School Accounting (Chart of Accounts &
 * Journal Entries), tablet drawer, mobile More menu, top-bar search, and navigation tests.
 *
 * Enforces:
 * - One canonical owner per available destination (zero duplicate hrefs).
 * - Zero misleading links (no Payroll/Vendors -> Accounts Payable, no Expenses -> Journal Entries,
 *   no Reports -> Report Cards, no Students/Teachers -> Rosters, no Classes -> Timetable,
 *   no Accounts Receivable -> Student Ledger).
 * - Identical role-based permission filtering across desktop, tablet, mobile, and search.
 */
import type { NavGroup } from '@/features/command/kit/CommandFrame';
import type { NavItem as PortalNavItem } from '@/features/portal/portalTypes';
import type { NavItem as ShellNavItem } from '@/lib/navigation';

import type {
  ActiveSchoolMatch,
  SchoolNavGroup,
  SchoolNavGroupId,
  SchoolNavItem,
  VisibleSchoolGroup,
  VisibleSchoolNav,
} from './school-navigation-types';

export const SCHOOL_NAV_GROUPS: readonly SchoolNavGroup[] = [
  { id: 'people-admissions', label: 'People & Admissions', icon: 'people', order: 1 },
  { id: 'academics', label: 'Academics', icon: 'cap', order: 2 },
  { id: 'finance', label: 'Finance', icon: 'wallet', order: 3 },
  { id: 'accounting', label: 'Accounting', icon: 'chart', order: 4 },
  { id: 'school-management', label: 'School Management', icon: 'building', order: 5 },
  { id: 'administration', label: 'Administration', icon: 'settings', order: 6 },
];

export const SCHOOL_NAV_ITEMS: readonly SchoolNavItem[] = [
  // ---- Top-level -------------------------------------------------------------
  {
    id: 'school-dashboard',
    label: 'Dashboard',
    href: '/',
    icon: 'home',
    status: 'available',
    aliases: ['School Dashboard', 'Home'],
    order: 1,
  },

  // ---- People & Admissions ---------------------------------------------------
  {
    id: 'school-admissions',
    label: 'Admissions',
    href: '/admin/admissions',
    parent: 'people-admissions',
    icon: 'clipboard',
    status: 'available',
    order: 1,
  },
  {
    id: 'school-students-dir',
    label: 'Students',
    href: '/admin/students',
    parent: 'people-admissions',
    icon: 'people',
    status: 'unavailable',
    aliases: ['Student Directory'],
    order: 2,
    unavailableReason: 'Dedicated Student Directory is scheduled for a future release; manage students in Rosters.',
  },
  {
    id: 'school-teachers-dir',
    label: 'Teachers',
    href: '/admin/teachers',
    parent: 'people-admissions',
    icon: 'person',
    status: 'unavailable',
    aliases: ['Teacher Directory'],
    order: 3,
    unavailableReason: 'Dedicated Teacher Directory is scheduled for a future release; manage teachers in Rosters.',
  },
  {
    id: 'school-rosters',
    label: 'Rosters',
    href: '/admin/rosters',
    parent: 'people-admissions',
    icon: 'columns',
    status: 'available',
    aliases: ['Roster Management', 'Students', 'Teachers', 'Parents'],
    order: 4,
  },

  // ---- Academics -------------------------------------------------------------
  {
    id: 'school-academics',
    label: 'Academic Structure',
    href: '/admin/academics',
    parent: 'academics',
    icon: 'cap',
    status: 'available',
    aliases: ['Academics', 'Academic year'],
    order: 1,
  },
  {
    id: 'school-classes',
    label: 'Classes & Streams',
    href: '/admin/classes',
    parent: 'academics',
    icon: 'book',
    status: 'unavailable',
    aliases: ['Classes'],
    order: 2,
    unavailableReason: 'Dedicated Classes & Streams view is scheduled for a future release.',
  },
  {
    id: 'school-timetable',
    label: 'Timetable',
    href: '/admin/timetable',
    parent: 'academics',
    icon: 'calendar',
    status: 'available',
    order: 3,
  },
  {
    id: 'school-attendance',
    label: 'Attendance',
    href: '/admin/attendance',
    parent: 'academics',
    icon: 'qr',
    status: 'available',
    order: 4,
  },
  {
    id: 'school-scan',
    label: 'QR Scanner',
    href: '/admin/scan',
    parent: 'academics',
    icon: 'scan',
    status: 'available',
    aliases: ['QR scanner'],
    order: 5,
  },
  {
    id: 'school-report-cards',
    label: 'Report Cards',
    href: '/admin/report-cards',
    parent: 'academics',
    icon: 'clipboard',
    status: 'available',
    aliases: ['Report cards'],
    order: 6,
  },
  {
    id: 'school-library',
    label: 'Library',
    href: '/admin/library',
    parent: 'academics',
    icon: 'library',
    status: 'available',
    order: 7,
  },
  {
    id: 'school-curriculum',
    label: 'Curriculum',
    href: '/curriculum',
    parent: 'academics',
    icon: 'map',
    status: 'available',
    order: 8,
  },
  {
    id: 'school-lessons',
    label: 'Lessons',
    href: '/learn/live',
    parent: 'academics',
    icon: 'play',
    status: 'available',
    aliases: ['Live Classes'],
    order: 9,
  },

  // ---- Finance ---------------------------------------------------------------
  {
    id: 'school-fees',
    label: 'Fees & Finance',
    href: '/admin/finance/fees',
    parent: 'finance',
    icon: 'wallet',
    status: 'available',
    aliases: ['Fees Management', 'Fees'],
    order: 1,
  },
  {
    id: 'school-ledger',
    label: 'Student Ledger',
    href: '/admin/finance/ledger',
    parent: 'finance',
    icon: 'doc',
    status: 'available',
    aliases: ['Student ledger', 'Ledger'],
    order: 2,
  },

  // ---- Accounting ------------------------------------------------------------
  {
    id: 'school-accounting-overview',
    label: 'Accounting Overview',
    href: '/admin/finance/accounting',
    parent: 'accounting',
    icon: 'chart',
    status: 'available',
    aliases: ['Accounting', 'Overview', 'Accounts Payable', 'Bank Reconciliation', 'Financial Reports'],
    order: 1,
  },
  {
    id: 'school-chart-of-accounts',
    label: 'Chart of Accounts',
    href: '/admin/finance/chart-of-accounts',
    parent: 'accounting',
    icon: 'clipboard',
    status: 'available',
    aliases: ['Chart of accounts'],
    order: 2,
  },
  {
    id: 'school-journal-entries',
    label: 'Journal Entries',
    href: '/admin/finance/journal-entries',
    parent: 'accounting',
    icon: 'doc',
    status: 'available',
    aliases: ['Journal entries'],
    order: 3,
  },
  {
    id: 'school-accounts-receivable',
    label: 'Accounts Receivable',
    href: '/admin/finance/receivables',
    parent: 'accounting',
    icon: 'database',
    status: 'unavailable',
    order: 4,
    unavailableReason: 'Dedicated Accounts Receivable module is scheduled for a future release.',
  },
  {
    id: 'school-expenses',
    label: 'Expenses',
    href: '/admin/finance/expenses',
    parent: 'accounting',
    icon: 'receipt',
    status: 'unavailable',
    order: 5,
    unavailableReason: 'Dedicated Expenses module is scheduled for a future release.',
  },
  {
    id: 'school-vendors',
    label: 'Vendors',
    href: '/admin/finance/vendors',
    parent: 'accounting',
    icon: 'building',
    status: 'unavailable',
    order: 6,
    unavailableReason: 'Dedicated Vendors directory is scheduled for a future release.',
  },
  {
    id: 'school-payroll',
    label: 'Payroll',
    href: '/admin/finance/payroll',
    parent: 'accounting',
    icon: 'people',
    status: 'unavailable',
    order: 7,
    unavailableReason: 'Dedicated Payroll module is scheduled for a future release.',
  },

  // ---- School Management -----------------------------------------------------
  {
    id: 'school-profile',
    label: 'School Profile',
    href: '/admin/school-profile',
    parent: 'school-management',
    icon: 'building',
    status: 'available',
    aliases: ['School profile'],
    order: 1,
  },
  {
    id: 'school-growth',
    label: 'School Growth',
    href: '/admin/growth',
    parent: 'school-management',
    icon: 'pulse',
    status: 'available',
    aliases: ['School growth'],
    order: 2,
  },
  {
    id: 'school-reports',
    label: 'School Reports',
    href: '/admin/reports',
    parent: 'school-management',
    icon: 'chart',
    status: 'unavailable',
    aliases: ['Reports'],
    order: 3,
    unavailableReason: 'Dedicated School Reports hub is scheduled for a future release.',
  },
  {
    id: 'school-network',
    label: 'School Network',
    href: '/network/school',
    parent: 'school-management',
    icon: 'globe',
    status: 'available',
    aliases: ['Community'],
    order: 4,
  },

  // ---- Standalone Communication ----------------------------------------------
  {
    id: 'school-messages',
    label: 'Messages',
    href: '/messages',
    icon: 'chat',
    status: 'available',
    aliases: ['Communication'],
    order: 50,
  },

  // ---- Administration --------------------------------------------------------
  {
    id: 'school-onboarding',
    label: 'Onboarding',
    href: '/admin/onboarding',
    parent: 'administration',
    icon: 'school',
    status: 'available',
    aliases: ['Set-up', 'Setup'],
    order: 1,
  },
  {
    id: 'school-subscription',
    label: 'Subscription & Billing',
    href: '/admin/subscription',
    parent: 'administration',
    icon: 'receipt',
    status: 'available',
    aliases: ['Subscription & billing'],
    order: 2,
  },
  {
    id: 'school-settings',
    label: 'Settings',
    href: '/admin/settings',
    parent: 'administration',
    icon: 'settings',
    status: 'available',
    aliases: ['Roles and audit'],
    order: 3,
  },
];

/** The 8 candidate missing destinations inside Institution Admin. */
export const MISSING_SCHOOL_ADMIN_DESTINATIONS: readonly SchoolNavItem[] = SCHOOL_NAV_ITEMS.filter(
  (i) => i.status === 'unavailable',
);

/** The 5 candidate missing destinations inside the School Network specialist workspace. */
export const MISSING_SCHOOL_NETWORK_DESTINATIONS: readonly { id: string; label: string; href: string }[] = [
  { id: 'network-jobs', label: 'Teaching Opportunities', href: '/network/school/jobs' },
  { id: 'network-events', label: 'Events', href: '/network/school/events' },
  { id: 'network-partnerships', label: 'Partnerships', href: '/network/school/partnerships' },
  { id: 'network-analytics', label: 'Analytics', href: '/network/school/analytics' },
  { id: 'network-posts', label: 'Posts & Updates', href: '/network/school/posts' },
];

/** Every currently available canonical Institution Admin destination. */
export const AVAILABLE_SCHOOL_DESTINATIONS: readonly SchoolNavItem[] = SCHOOL_NAV_ITEMS.filter(
  (i) => i.status === 'available',
);

export interface VisibleSchoolNavOptions {
  /** Whether to show unavailable destinations as disabled items (defaults to false for production). */
  showUnavailable?: boolean;
  /** Role-based permission checker applied identically across desktop, tablet, mobile, and search. */
  may?: (path: string) => boolean;
}

function isSchoolItemVisible(item: SchoolNavItem, opts: VisibleSchoolNavOptions): boolean {
  if (item.status === 'restricted') return false;
  if (item.status === 'unavailable') return Boolean(opts.showUnavailable);
  const perm = item.permission ?? item.href;
  return opts.may ? opts.may(perm) : true;
}

/** Builds the filtered, structured Institution Admin sidebar tree. */
export function buildVisibleSchoolNav(opts: VisibleSchoolNavOptions = {}): VisibleSchoolNav {
  const topItems = SCHOOL_NAV_ITEMS.filter(
    (item) => !item.parent && item.order < 50 && isSchoolItemVisible(item, opts),
  ).sort((a, b) => a.order - b.order);

  const standaloneItems = SCHOOL_NAV_ITEMS.filter(
    (item) => !item.parent && item.order >= 50 && isSchoolItemVisible(item, opts),
  ).sort((a, b) => a.order - b.order);

  const groups: VisibleSchoolGroup[] = [];
  for (const group of [...SCHOOL_NAV_GROUPS].sort((a, b) => a.order - b.order)) {
    const items = SCHOOL_NAV_ITEMS.filter(
      (item) => item.parent === group.id && isSchoolItemVisible(item, opts),
    ).sort((a, b) => a.order - b.order);
    if (items.length > 0) {
      groups.push({ group, items });
    }
  }

  return { topItems, groups, standaloneItems };
}

/**
 * Resolves the single active canonical item for the current Institution Admin route.
 * Uses exact pathname match first, then longest prefix match, then legacy `active`/`sub` props.
 */
export function resolveActiveSchoolItem(
  pathname: string | null | undefined,
  fallbackActive?: string,
  fallbackSub?: string,
): ActiveSchoolMatch | null {
  const rawPath = (pathname ?? '').trim();
  const hasRealPath = rawPath.length > 0;
  const cleanPath = hasRealPath ? rawPath.split(/[?#]/, 1)[0].replace(/\/+$/, '') || '/' : '';
  const rootExplicitNonHome =
    cleanPath === '/' &&
    Boolean(fallbackActive && !['dashboard', 'home'].includes(fallbackActive.trim().toLowerCase()));

  if (hasRealPath && !rootExplicitNonHome) {
    const exact = AVAILABLE_SCHOOL_DESTINATIONS.find((i) => i.href === cleanPath);
    if (exact) return { item: exact, groupId: exact.parent };

    const prefixMatches = AVAILABLE_SCHOOL_DESTINATIONS.filter(
      (i) => i.href !== '/' && cleanPath.startsWith(`${i.href}/`),
    ).sort((a, b) => b.href.length - a.href.length);
    if (prefixMatches[0]) {
      return { item: prefixMatches[0], groupId: prefixMatches[0].parent };
    }
  }

  const findByLabel = (candidate: string | undefined, groupId?: SchoolNavGroupId): SchoolNavItem | undefined => {
    const needle = (candidate ?? '').trim().toLowerCase();
    if (!needle) return undefined;
    const pool = groupId
      ? AVAILABLE_SCHOOL_DESTINATIONS.filter((i) => i.parent === groupId)
      : AVAILABLE_SCHOOL_DESTINATIONS;
    return (
      pool.find((i) => i.label.toLowerCase() === needle) ??
      pool.find((i) => i.aliases?.some((a) => a.toLowerCase() === needle))
    );
  };

  const activeGroup = SCHOOL_NAV_GROUPS.find(
    (g) => g.label.toLowerCase() === (fallbackActive ?? '').trim().toLowerCase(),
  );
  if (fallbackSub) {
    const bySub = findByLabel(fallbackSub, activeGroup?.id) ?? findByLabel(fallbackSub);
    if (bySub) return { item: bySub, groupId: bySub.parent };
  }
  if (fallbackActive) {
    const byActive = findByLabel(fallbackActive);
    if (byActive) return { item: byActive, groupId: byActive.parent };
  }
  return null;
}

/** Searches permitted available Institution Admin destinations by canonical label, group, href, or alias. */
export function searchSchoolNav(
  query: string,
  opts: { may?: (path: string) => boolean } = {},
): { item: SchoolNavItem; groupLabel?: string }[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const groupNames = new Map(SCHOOL_NAV_GROUPS.map((g) => [g.id, g.label]));
  const out: { item: SchoolNavItem; groupLabel?: string }[] = [];

  for (const item of AVAILABLE_SCHOOL_DESTINATIONS) {
    if (!isSchoolItemVisible(item, { may: opts.may })) continue;
    const groupLabel = item.parent ? groupNames.get(item.parent) : undefined;
    const haystack = [item.label, groupLabel ?? '', item.href, ...(item.aliases ?? [])]
      .join(' ')
      .toLowerCase();
    if (haystack.includes(q)) {
      out.push({ item, groupLabel });
    }
  }
  return out.slice(0, 8);
}

/** Flat `PortalNavItem[]` projection for `ADMIN_NAV` and `ACADEMICS_NAV` consumers. */
export function toSchoolFlatNav(): readonly PortalNavItem[] {
  const tree = buildVisibleSchoolNav({ showUnavailable: false });
  return [
    ...tree.topItems,
    ...tree.groups.flatMap((g) => g.items),
    ...tree.standaloneItems,
  ].map((item) => ({
    label: item.label,
    icon: item.icon,
    href: item.href,
  }));
}

/** Grouped `NavGroup[]` projection for `BOOKS_NAV` compatibility. */
export function toSchoolNavGroups(): readonly NavGroup[] {
  const tree = buildVisibleSchoolNav({ showUnavailable: false });
  const out: NavGroup[] = [];
  for (const item of tree.topItems) {
    out.push({ label: item.label, icon: item.icon, href: item.href });
  }
  for (const g of tree.groups) {
    out.push({
      label: g.group.label,
      icon: g.group.icon,
      children: g.items.map((c) => ({ label: c.label, href: c.href })),
    });
  }
  for (const item of tree.standaloneItems) {
    out.push({ label: item.label, icon: item.icon, href: item.href });
  }
  return out;
}

/** Projects the authoritative registry into `lib/navigation.ts` `MENUS.school`. */
export function schoolShellNavItems(): readonly ShellNavItem[] {
  const tree = buildVisibleSchoolNav({ showUnavailable: false });
  const out: ShellNavItem[] = [];
  for (const item of tree.topItems) {
    out.push({ key: item.id, label: item.label, href: item.href, icon: item.icon });
  }
  for (const g of tree.groups) {
    for (const item of g.items) {
      out.push({
        key: item.id,
        label: item.label,
        href: item.href,
        icon: item.icon,
        group: g.group.label,
      });
    }
  }
  for (const item of tree.standaloneItems) {
    out.push({ key: item.id, label: item.label, href: item.href, icon: item.icon });
  }
  return out;
}
