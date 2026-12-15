/**
 * Single authoritative Platform Admin (Maple Command + Platform Finance) navigation registry.
 *
 * Non-negotiable rules enforced here and tested in `command-navigation.test.ts`:
 * 1. One shared sidebar definition across Maple Command and Platform Finance.
 * 2. One canonical owner per available destination (no duplicate hrefs).
 * 3. Unavailable destinations never redirect to unrelated pages; they are hidden by default
 *    in production builds and explicitly disabled if shown for development tracking.
 * 4. Expandable groups expand/collapse independently without triggering route navigation.
 * 5. Historical names live in `aliases` for search without creating duplicate sidebar entries.
 */
import type { NavGroup } from '@/features/command/kit/CommandFrame';
import type { NavItem } from '@/lib/navigation';

import type {
  ActiveCommandMatch,
  CommandNavGroup,
  CommandNavGroupId,
  CommandNavItem,
  CommandNavSubsection,
  VisibleCommandGroup,
  VisibleCommandNav,
} from './command-navigation-types';

const F = '/command/finance';

export const FINANCE_SUBSECTIONS: readonly CommandNavSubsection[] = [
  { id: 'overview', label: 'OVERVIEW', order: 1 },
  { id: 'billing-collections', label: 'BILLING & COLLECTIONS', order: 2 },
  { id: 'payments-obligations', label: 'PAYMENTS & OBLIGATIONS', order: 3 },
  { id: 'accounting', label: 'ACCOUNTING', order: 4 },
  { id: 'planning-reporting', label: 'PLANNING & REPORTING', order: 5 },
  { id: 'configuration', label: 'CONFIGURATION', order: 6 },
];

export const COMMAND_NAV_GROUPS: readonly CommandNavGroup[] = [
  { id: 'users-growth', label: 'Users & Growth', icon: 'people', order: 1 },
  { id: 'institutions', label: 'Institutions', icon: 'building', order: 2 },
  { id: 'learning-academic', label: 'Learning & Academic', icon: 'book', order: 3 },
  { id: 'commerce', label: 'Commerce', icon: 'cart', order: 4 },
  { id: 'finance', label: 'Finance', icon: 'wallet', order: 5, subsections: FINANCE_SUBSECTIONS },
  { id: 'operations', label: 'Operations', icon: 'settings', order: 6 },
  { id: 'security', label: 'Security', icon: 'shield', order: 7 },
  { id: 'trust-safety', label: 'Trust & Safety', icon: 'verified', order: 8 },
  { id: 'communications', label: 'Communications', icon: 'chat', order: 9 },
];

export const COMMAND_NAV_ITEMS: readonly CommandNavItem[] = [
  // ---- Top-level primary destinations ----------------------------------------
  {
    id: 'command-home',
    label: 'Home',
    href: '/',
    icon: 'home',
    status: 'available',
    placement: 'primary',
    aliases: ['Platform Home'],
    order: 1,
  },
  {
    id: 'executive-overview',
    label: 'Executive Overview',
    href: '/command/overview',
    icon: 'chart',
    status: 'available',
    placement: 'primary',
    aliases: ['Dashboard', 'Overview'],
    order: 2,
  },

  // ---- Users & Growth (4 planned destinations) -------------------------------
  {
    id: 'users-management',
    label: 'User Management',
    href: '/command/growth',
    parent: 'users-growth',
    icon: 'people',
    status: 'unavailable',
    placement: 'primary',
    order: 1,
    unavailableReason: 'Dedicated User Management view is scheduled for a future release.',
  },
  {
    id: 'users-engagement',
    label: 'Engagement',
    href: '/command/engagement',
    parent: 'users-growth',
    icon: 'sparkle',
    status: 'unavailable',
    placement: 'primary',
    order: 2,
    unavailableReason: 'Dedicated Engagement analytics view is scheduled for a future release.',
  },
  {
    id: 'users-retention',
    label: 'Retention',
    href: '/command/retention',
    parent: 'users-growth',
    icon: 'sync',
    status: 'unavailable',
    placement: 'primary',
    order: 3,
    unavailableReason: 'Dedicated Retention analytics view is scheduled for a future release.',
  },
  {
    id: 'users-regions',
    label: 'Regions',
    href: '/command/regions',
    parent: 'users-growth',
    icon: 'globe',
    status: 'unavailable',
    placement: 'primary',
    order: 4,
    unavailableReason: 'Dedicated Regional analytics view is scheduled for a future release.',
  },

  // ---- Institutions ----------------------------------------------------------
  {
    id: 'institutions-onboarding',
    label: 'Institutional Onboarding',
    href: '/command/institutions',
    parent: 'institutions',
    icon: 'building',
    status: 'available',
    placement: 'primary',
    aliases: ['Institutions', 'Users & Institutions', 'School Pipeline'],
    order: 1,
  },
  {
    id: 'institutions-schools',
    label: 'Schools',
    href: '/command/schools',
    parent: 'institutions',
    icon: 'school',
    status: 'unavailable',
    placement: 'primary',
    order: 2,
    unavailableReason: 'Dedicated Schools directory is scheduled for a future release.',
  },

  // ---- Learning & Academic ---------------------------------------------------
  {
    id: 'learning-live-classes',
    label: 'Live Classes',
    href: '/command/classes/live',
    parent: 'learning-academic',
    icon: 'screen',
    status: 'unavailable',
    placement: 'primary',
    aliases: ['Classes (Live)'],
    order: 1,
    unavailableReason: 'Dedicated Live Classes monitor is scheduled for a future release.',
  },
  {
    id: 'learning-curricula',
    label: 'Curricula',
    href: '/command/curricula',
    parent: 'learning-academic',
    icon: 'book',
    status: 'available',
    placement: 'primary',
    aliases: ['Learning & Content'],
    order: 2,
  },
  {
    id: 'learning-curriculum-review',
    label: 'Curriculum Review',
    href: '/command/alignment',
    parent: 'learning-academic',
    icon: 'check',
    status: 'available',
    placement: 'primary',
    aliases: ['Learning & Academic', 'Alignment'],
    order: 3,
  },
  {
    id: 'learning-digital-library',
    label: 'Digital Library',
    href: '/learn/library',
    parent: 'learning-academic',
    icon: 'library',
    status: 'available',
    placement: 'primary',
    aliases: ['Library'],
    order: 4,
  },

  // ---- Commerce --------------------------------------------------------------
  {
    id: 'commerce-marketplace',
    label: 'Marketplace & GMV',
    href: '/command/commerce',
    parent: 'commerce',
    icon: 'cart',
    status: 'unavailable',
    placement: 'primary',
    aliases: ['Marketplace', 'Commerce (GMV)'],
    order: 1,
    unavailableReason: 'Dedicated Marketplace & GMV view is scheduled for a future release.',
  },

  // ---- Finance (6 compact subsections) ---------------------------------------
  // OVERVIEW
  {
    id: 'finance-overview',
    label: 'Finance Overview',
    href: '/command/finance',
    parent: 'finance',
    subsection: 'overview',
    icon: 'chart',
    status: 'unavailable',
    placement: 'primary',
    aliases: ['Finance Home'],
    order: 1,
    unavailableReason: 'Dedicated Finance Overview hub is scheduled for a future release.',
  },
  {
    id: 'finance-revenue',
    label: 'Revenue & Escrow',
    href: `${F}/revenue`,
    parent: 'finance',
    subsection: 'overview',
    icon: 'chart',
    status: 'available',
    placement: 'primary',
    aliases: ['Revenue', 'Revenue & Earnings'],
    order: 2,
  },

  // BILLING & COLLECTIONS
  {
    id: 'finance-subscriptions',
    label: 'Subscriptions',
    href: `${F}/subscriptions`,
    parent: 'finance',
    subsection: 'billing-collections',
    icon: 'sync',
    status: 'available',
    placement: 'primary',
    order: 3,
  },
  {
    id: 'finance-transactions',
    label: 'Transactions',
    href: `${F}/transactions`,
    parent: 'finance',
    subsection: 'billing-collections',
    icon: 'wallet',
    status: 'available',
    placement: 'primary',
    aliases: ['Payment transactions'],
    order: 4,
  },
  {
    id: 'finance-invoices',
    label: 'Invoices',
    href: `${F}/invoices`,
    parent: 'finance',
    subsection: 'billing-collections',
    icon: 'receipt',
    status: 'available',
    placement: 'primary',
    order: 5,
  },
  {
    id: 'finance-receivables',
    label: 'Receivables',
    href: `${F}/receivables`,
    parent: 'finance',
    subsection: 'billing-collections',
    icon: 'database',
    status: 'available',
    placement: 'primary',
    order: 6,
  },
  {
    id: 'finance-settlements',
    label: 'Settlements',
    href: `${F}/settlements`,
    parent: 'finance',
    subsection: 'billing-collections',
    icon: 'layers',
    status: 'available',
    placement: 'primary',
    order: 7,
  },

  // PAYMENTS & OBLIGATIONS
  {
    id: 'finance-payouts',
    label: 'Payouts',
    href: `${F}/payouts`,
    parent: 'finance',
    subsection: 'payments-obligations',
    icon: 'wallet',
    status: 'available',
    placement: 'primary',
    order: 8,
  },
  {
    id: 'finance-teacher-payables',
    label: 'Teacher Payables',
    href: `${F}/teacher-payables`,
    parent: 'finance',
    subsection: 'payments-obligations',
    icon: 'people',
    status: 'available',
    placement: 'primary',
    order: 9,
  },
  {
    id: 'finance-expenses',
    label: 'Expenses',
    href: `${F}/expenses`,
    parent: 'finance',
    subsection: 'payments-obligations',
    icon: 'wallet',
    status: 'available',
    placement: 'primary',
    aliases: ['Corporate expenses'],
    order: 10,
  },
  {
    id: 'finance-payroll',
    label: 'Payroll',
    href: `${F}/payroll`,
    parent: 'finance',
    subsection: 'payments-obligations',
    icon: 'people',
    status: 'available',
    placement: 'primary',
    aliases: ['Corporate payroll'],
    order: 11,
  },
  {
    id: 'finance-contracts',
    label: 'Contracts',
    href: `${F}/contracts`,
    parent: 'finance',
    subsection: 'payments-obligations',
    icon: 'doc',
    status: 'available',
    placement: 'primary',
    order: 12,
  },

  // ACCOUNTING
  {
    id: 'finance-general-ledger',
    label: 'General Ledger',
    href: `${F}/accounting`,
    parent: 'finance',
    subsection: 'accounting',
    icon: 'book',
    status: 'available',
    placement: 'primary',
    aliases: ['Accounting'],
    order: 13,
  },
  {
    id: 'finance-auto-accountant',
    label: 'Auto Accountant',
    href: `${F}/automation`,
    parent: 'finance',
    subsection: 'accounting',
    icon: 'sparkle',
    status: 'unavailable',
    placement: 'primary',
    order: 14,
    unavailableReason: 'Dedicated Auto Accountant workspace is scheduled for a future release.',
  },
  {
    id: 'finance-revenue-recognition',
    label: 'Revenue Recognition',
    href: `${F}/revenue-recognition`,
    parent: 'finance',
    subsection: 'accounting',
    icon: 'layers',
    status: 'available',
    placement: 'primary',
    order: 15,
  },
  {
    id: 'finance-periods',
    label: 'Financial Close & Periods',
    href: `${F}/periods`,
    parent: 'finance',
    subsection: 'accounting',
    icon: 'calendar',
    status: 'unavailable',
    placement: 'primary',
    aliases: ['Close & Periods'],
    order: 16,
    unavailableReason: 'Dedicated Financial Close & Periods view is scheduled for a future release.',
  },
  {
    id: 'finance-tax',
    label: 'Tax & Compliance',
    href: `${F}/tax`,
    parent: 'finance',
    subsection: 'accounting',
    icon: 'percent',
    status: 'available',
    placement: 'primary',
    aliases: ['Tax and compliance'],
    order: 17,
  },

  // PLANNING & REPORTING
  {
    id: 'finance-treasury',
    label: 'Treasury',
    href: `${F}/treasury`,
    parent: 'finance',
    subsection: 'planning-reporting',
    icon: 'wallet',
    status: 'unavailable',
    placement: 'primary',
    order: 18,
    unavailableReason: 'Dedicated Treasury view is scheduled for a future release.',
  },
  {
    id: 'finance-forecasting',
    label: 'Forecasting',
    href: `${F}/forecast`,
    parent: 'finance',
    subsection: 'planning-reporting',
    icon: 'chart',
    status: 'available',
    placement: 'primary',
    order: 19,
  },
  {
    id: 'finance-reports',
    label: 'Financial Reports',
    href: `${F}/reports`,
    parent: 'finance',
    subsection: 'planning-reporting',
    icon: 'doc',
    status: 'available',
    placement: 'primary',
    aliases: ['Reports'],
    order: 20,
  },
  {
    id: 'finance-profitability',
    label: 'Profitability',
    href: `${F}/profitability`,
    parent: 'finance',
    subsection: 'planning-reporting',
    icon: 'chart',
    status: 'available',
    placement: 'primary',
    order: 21,
  },

  // CONFIGURATION
  {
    id: 'finance-integrations',
    label: 'Integrations',
    href: `${F}/integrations`,
    parent: 'finance',
    subsection: 'configuration',
    icon: 'link',
    status: 'available',
    placement: 'primary',
    order: 22,
  },

  // ---- Operations ------------------------------------------------------------
  {
    id: 'ops-system',
    label: 'System Operations',
    href: '/command/ops',
    parent: 'operations',
    icon: 'live',
    status: 'available',
    placement: 'primary',
    aliases: ['Operations', 'System Health'],
    order: 1,
  },
  {
    id: 'ops-livekit',
    label: 'LiveKit Health',
    href: '/command/ops/livekit',
    parent: 'operations',
    icon: 'pulse',
    status: 'unavailable',
    placement: 'primary',
    order: 2,
    unavailableReason: 'Dedicated LiveKit Health view is scheduled for a future release.',
  },
  {
    id: 'ops-queues',
    label: 'Job Queues',
    href: '/command/ops/queues',
    parent: 'operations',
    icon: 'layers',
    status: 'unavailable',
    placement: 'primary',
    aliases: ['Job Queues (River)'],
    order: 3,
    unavailableReason: 'Dedicated Job Queues view is scheduled for a future release.',
  },
  {
    id: 'ops-infrastructure',
    label: 'Infrastructure',
    href: '/command/ops/infrastructure',
    parent: 'operations',
    icon: 'database',
    status: 'unavailable',
    placement: 'primary',
    order: 4,
    unavailableReason: 'Dedicated Infrastructure view is scheduled for a future release.',
  },
  {
    id: 'ops-incidents',
    label: 'Alerts & Incidents',
    href: '/command/ops/incidents',
    parent: 'operations',
    icon: 'alert',
    status: 'unavailable',
    placement: 'primary',
    order: 5,
    unavailableReason: 'Dedicated Alerts & Incidents view is scheduled for a future release.',
  },

  // ---- Security --------------------------------------------------------------
  {
    id: 'security-dashboard',
    label: 'Security Dashboard',
    href: '/command/security',
    parent: 'security',
    icon: 'shield',
    status: 'available',
    placement: 'primary',
    aliases: ['Security'],
    order: 1,
  },
  {
    id: 'security-audit-logs',
    label: 'Audit Logs',
    href: '/command/security/audit-logs',
    parent: 'security',
    icon: 'clipboard',
    status: 'available',
    placement: 'primary',
    aliases: ['Audit Log'],
    order: 2,
  },
  {
    id: 'security-data-requests',
    label: 'Data Requests',
    href: '/command/security/data-requests',
    parent: 'security',
    icon: 'lock',
    status: 'available',
    placement: 'primary',
    order: 3,
  },
  {
    id: 'security-support',
    label: 'Support Escalations',
    href: '/command/security/support',
    parent: 'security',
    icon: 'help',
    status: 'available',
    placement: 'primary',
    aliases: ['Support'],
    order: 4,
  },

  // ---- Trust & Safety --------------------------------------------------------
  {
    id: 'trust-hub',
    label: 'Trust Hub',
    href: '/command/trust',
    parent: 'trust-safety',
    icon: 'flag',
    status: 'available',
    placement: 'primary',
    aliases: ['Trust & Safety', 'Trust and safety'],
    order: 1,
  },
  {
    id: 'trust-verification-queue',
    label: 'Verification Queue',
    href: '/command/trust-queue',
    parent: 'trust-safety',
    icon: 'check',
    status: 'available',
    placement: 'primary',
    designCount: 47,
    order: 2,
  },
  {
    id: 'trust-flagged',
    label: 'Flagged Content',
    href: '/command/trust/flagged',
    parent: 'trust-safety',
    icon: 'flag',
    status: 'unavailable',
    placement: 'primary',
    designCount: 12,
    order: 3,
    unavailableReason: 'Dedicated Flagged Content view is scheduled for a future release.',
  },
  {
    id: 'trust-safeguarding',
    label: 'Safeguarding Alerts',
    href: '/command/trust/safeguarding',
    parent: 'trust-safety',
    icon: 'alert',
    status: 'unavailable',
    placement: 'primary',
    designCount: 5,
    order: 4,
    unavailableReason: 'Dedicated Safeguarding Alerts view is scheduled for a future release.',
  },
  {
    id: 'trust-appeals',
    label: 'Appeals',
    href: '/command/trust/appeals',
    parent: 'trust-safety',
    icon: 'clipboard',
    status: 'unavailable',
    placement: 'primary',
    designCount: 3,
    order: 5,
    unavailableReason: 'Dedicated Appeals view is scheduled for a future release.',
  },
  {
    id: 'trust-policies',
    label: 'Policy Rules',
    href: '/command/trust/policies',
    parent: 'trust-safety',
    icon: 'doc',
    status: 'unavailable',
    placement: 'primary',
    order: 6,
    unavailableReason: 'Dedicated Policy Rules view is scheduled for a future release.',
  },

  // ---- Communications --------------------------------------------------------
  {
    id: 'comms-messages',
    label: 'Messages',
    href: '/command/communications',
    parent: 'communications',
    icon: 'chat',
    status: 'available',
    placement: 'primary',
    aliases: ['Communications'],
    order: 1,
  },
  {
    id: 'comms-announcements',
    label: 'Announcements',
    href: '/command/communications/announcements',
    parent: 'communications',
    icon: 'megaphone',
    status: 'available',
    placement: 'primary',
    order: 2,
  },
  {
    id: 'comms-broadcasts',
    label: 'Broadcasts',
    href: '/command/communications/broadcasts',
    parent: 'communications',
    icon: 'send',
    status: 'available',
    placement: 'primary',
    order: 3,
  },
  {
    id: 'comms-templates',
    label: 'Templates',
    href: '/command/communications/templates',
    parent: 'communications',
    icon: 'doc',
    status: 'unavailable',
    placement: 'primary',
    order: 4,
    unavailableReason: 'Dedicated Templates manager is scheduled for a future release.',
  },
  {
    id: 'comms-logs',
    label: 'Notification Logs',
    href: '/command/communications/logs',
    parent: 'communications',
    icon: 'clipboard',
    status: 'unavailable',
    placement: 'primary',
    order: 5,
    unavailableReason: 'Dedicated Notification Logs view is scheduled for a future release.',
  },

  // ---- Standalone primary (bottom) -------------------------------------------
  {
    id: 'platform-reports',
    label: 'Platform Reports',
    href: '/command/reports',
    icon: 'chart',
    status: 'unavailable',
    placement: 'primary',
    aliases: ['General Reports'],
    order: 99,
    unavailableReason: 'Dedicated Platform Reports view is scheduled for a future release.',
  },

  // ---- Bottom utility items --------------------------------------------------
  {
    id: 'platform-settings',
    label: 'Platform Settings',
    href: '/command/settings',
    icon: 'settings',
    status: 'unavailable',
    placement: 'utility',
    aliases: ['Settings'],
    order: 1,
    unavailableReason: 'Dedicated Platform Settings view is scheduled for a future release.',
  },
];

/** The 23 destinations registered as unavailable for separate future development. */
export const MISSING_COMMAND_DESTINATIONS: readonly CommandNavItem[] = COMMAND_NAV_ITEMS.filter(
  (item) => item.status === 'unavailable',
);

/** Every currently available canonical destination. */
export const AVAILABLE_COMMAND_DESTINATIONS: readonly CommandNavItem[] = COMMAND_NAV_ITEMS.filter(
  (item) => item.status === 'available',
);

export interface VisibleCommandNavOptions {
  /** Whether to include design-only sample badge counts (never true in real builds). */
  design?: boolean;
  /** Whether to include unavailable destinations as disabled items (defaults to false for production polish). */
  showUnavailable?: boolean;
  /** Role-based permission filter. */
  may?: (path: string) => boolean;
}

function isItemVisible(item: CommandNavItem, opts: VisibleCommandNavOptions): boolean {
  if (item.status === 'restricted') return false;
  if (item.status === 'unavailable') return Boolean(opts.showUnavailable);
  const permPath = item.permission ?? item.href;
  return opts.may ? opts.may(permPath) : true;
}

/** Builds the filtered, structured sidebar tree from the single authoritative registry. */
export function buildVisibleCommandNav(opts: VisibleCommandNavOptions = {}): VisibleCommandNav {
  const topItems = COMMAND_NAV_ITEMS.filter(
    (item) => item.placement === 'primary' && !item.parent && item.order < 50 && isItemVisible(item, opts),
  ).sort((a, b) => a.order - b.order);

  const standaloneBottom = COMMAND_NAV_ITEMS.filter(
    (item) => item.placement === 'primary' && !item.parent && item.order >= 50 && isItemVisible(item, opts),
  ).sort((a, b) => a.order - b.order);

  const groups: VisibleCommandGroup[] = [];
  for (const group of [...COMMAND_NAV_GROUPS].sort((a, b) => a.order - b.order)) {
    const groupItems = COMMAND_NAV_ITEMS.filter(
      (item) => item.placement === 'primary' && item.parent === group.id && isItemVisible(item, opts),
    ).sort((a, b) => a.order - b.order);
    if (groupItems.length === 0) continue;

    if (group.subsections?.length) {
      const subsections = [...group.subsections]
        .sort((a, b) => a.order - b.order)
        .map((sub) => ({
          subsection: sub,
          items: groupItems.filter((item) => item.subsection === sub.id),
        }))
        .filter((entry) => entry.items.length > 0);
      groups.push({ group, items: groupItems, subsections });
    } else {
      groups.push({ group, items: groupItems });
    }
  }

  const utilityItems = COMMAND_NAV_ITEMS.filter(
    (item) => item.placement === 'utility' && isItemVisible(item, opts),
  ).sort((a, b) => a.order - b.order);

  return { topItems, groups, standaloneBottom, utilityItems };
}

/**
 * Resolves the single active canonical item for the current route.
 * Prefers exact pathname match (making `/` Home and `/command/overview` Executive Overview distinct),
 * then longest prefix match, then falls back cleanly to legacy `active`/`sub` props passed by views.
 */
export function resolveActiveCommandItem(
  pathname: string | null | undefined,
  fallbackActive?: string,
  fallbackSub?: string,
): ActiveCommandMatch | null {
  const rawPath = (pathname ?? '').trim();
  const hasRealPath = rawPath.length > 0;
  const cleanPath = hasRealPath ? rawPath.replace(/\/+$/, '') || '/' : '';
  const rootExplicitNonHome =
    cleanPath === '/' &&
    Boolean(fallbackActive && fallbackActive.trim().toLowerCase() !== 'home');

  if (hasRealPath && !rootExplicitNonHome) {
    // 1. Exact href match among available items.
    const exact = AVAILABLE_COMMAND_DESTINATIONS.find((item) => item.href === cleanPath);
    if (exact) return { item: exact, groupId: exact.parent };

    // 2. Longest non-root prefix match (e.g. /command/security/audit-logs/123).
    const prefixMatches = AVAILABLE_COMMAND_DESTINATIONS.filter(
      (item) => item.href !== '/' && cleanPath.startsWith(`${item.href}/`),
    ).sort((a, b) => b.href.length - a.href.length);
    if (prefixMatches[0]) {
      return { item: prefixMatches[0], groupId: prefixMatches[0].parent };
    }
  }

  // 3. Fallback resolution via legacy active/sub props (for unit/design renders without router pathname).
  const matchLabel = (candidate: string | undefined, groupId?: CommandNavGroupId): CommandNavItem | undefined => {
    const needle = (candidate ?? '').trim().toLowerCase();
    if (!needle) return undefined;
    const pool = groupId
      ? AVAILABLE_COMMAND_DESTINATIONS.filter((i) => i.parent === groupId)
      : AVAILABLE_COMMAND_DESTINATIONS;
    return (
      pool.find((i) => i.label.toLowerCase() === needle) ??
      pool.find((i) => i.aliases?.some((a) => a.toLowerCase() === needle))
    );
  };

  const activeGroup = COMMAND_NAV_GROUPS.find(
    (g) => g.label.toLowerCase() === (fallbackActive ?? '').trim().toLowerCase(),
  );
  if (fallbackSub) {
    const bySub = matchLabel(fallbackSub, activeGroup?.id) ?? matchLabel(fallbackSub);
    if (bySub) return { item: bySub, groupId: bySub.parent };
  }
  if (fallbackActive) {
    const byActive = matchLabel(fallbackActive);
    if (byActive) return { item: byActive, groupId: byActive.parent };
  }
  return null;
}

/** Searches available Command items by canonical label, group, subsection, href, or historical alias. */
export function searchCommandNav(
  query: string,
  opts: { may?: (path: string) => boolean } = {},
): { item: CommandNavItem; groupLabel?: string }[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const groupName = new Map(COMMAND_NAV_GROUPS.map((g) => [g.id, g.label]));
  const subName = new Map(FINANCE_SUBSECTIONS.map((s) => [s.id, s.label]));
  const results: { item: CommandNavItem; groupLabel?: string }[] = [];

  for (const item of AVAILABLE_COMMAND_DESTINATIONS) {
    if (!isItemVisible(item, { may: opts.may })) continue;
    const gLabel = item.parent ? groupName.get(item.parent) : undefined;
    const sLabel = item.subsection ? subName.get(item.subsection) : undefined;
    const haystack = [item.label, gLabel ?? '', sLabel ?? '', item.href, ...(item.aliases ?? [])]
      .join(' ')
      .toLowerCase();
    if (haystack.includes(q)) {
      results.push({ item, groupLabel: gLabel });
    }
  }
  return results.slice(0, 8);
}

/**
 * Legacy `NavGroup[]` projection built from the single authoritative registry
 * so existing consumers (`cmdNav`, `CMD_NAV`, `FIN_NAV`, tests) read one source of truth.
 */
export function toCommandNavGroups(design: boolean): readonly NavGroup[] {
  const tree = buildVisibleCommandNav({ design, showUnavailable: false });
  const out: NavGroup[] = [];
  for (const item of tree.topItems) {
    out.push({ label: item.label, icon: item.icon, href: item.href });
  }
  for (const g of tree.groups) {
    out.push({
      label: g.group.label,
      icon: g.group.icon,
      children: g.items.map((c) => ({
        label: c.label,
        href: c.href,
        count: design ? c.designCount : undefined,
      })),
    });
  }
  return out;
}

/** Projects the authoritative registry into `lib/navigation.ts` `NavItem[]` for tablet drawer & mobile More menu. */
export function commandShellNavItems(): readonly NavItem[] {
  const tree = buildVisibleCommandNav({ showUnavailable: false });
  const out: NavItem[] = [];
  for (const item of tree.topItems) {
    out.push({
      key: item.id,
      label: item.label,
      short: item.label === 'Executive Overview' ? 'Overview' : item.label,
      href: item.href,
      icon: item.icon,
    });
  }
  for (const g of tree.groups) {
    for (const item of g.items) {
      out.push({
        key: item.id,
        label: item.label,
        short: item.label === 'Trust Hub' ? 'Trust' : item.label === 'Curriculum Review' ? 'Review' : undefined,
        href: item.href,
        icon: item.icon,
        group: g.group.label,
      });
    }
  }
  return out;
}
