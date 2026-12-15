import type { IconName } from '@/lib/icons';

/**
 * Availability state for a Platform Admin / Maple Command navigation destination:
 * - `available`: opens its single canonical working destination.
 * - `unavailable`: destination not yet developed; hidden in production by default, disabled when tracked.
 * - `restricted`: hidden from accounts lacking the required permission.
 */
export type CommandNavStatus = 'available' | 'unavailable' | 'restricted';

export type CommandNavGroupId =
  | 'users-growth'
  | 'institutions'
  | 'learning-academic'
  | 'commerce'
  | 'finance'
  | 'operations'
  | 'security'
  | 'trust-safety'
  | 'communications';

export type FinanceSubsectionId =
  | 'overview'
  | 'billing-collections'
  | 'payments-obligations'
  | 'accounting'
  | 'planning-reporting'
  | 'configuration';

export interface CommandNavSubsection {
  id: FinanceSubsectionId;
  label: string;
  order: number;
}

export interface CommandNavItem {
  /** Permanent unique identifier. */
  id: string;
  /** Standardised display label used across desktop, tablet, mobile, and finance. */
  label: string;
  /** Canonical destination path (unique among all available items). */
  href: string;
  /** Parent expandable group, or undefined for top-level / utility items. */
  parent?: CommandNavGroupId;
  /** Optional compact non-clickable subsection heading inside a large group (e.g. Finance). */
  subsection?: FinanceSubsectionId;
  /** Approved Maple icon name. */
  icon: IconName;
  /** Availability state. */
  status: CommandNavStatus;
  /** Section where this item renders. */
  placement: 'primary' | 'utility';
  /** Existing access-rule path used for permission checks (defaults to href). */
  permission?: string;
  /** Historical or alternate names kept searchable without creating duplicate sidebar items. */
  aliases?: readonly string[];
  /** Display order within its group or section. */
  order: number;
  /** Optional design-only sample badge count (never shown in live builds). */
  designCount?: number;
  /** Explicit availability explanation shown for unavailable items when tracked in dev. */
  unavailableReason?: string;
}

export interface CommandNavGroup {
  id: CommandNavGroupId;
  label: string;
  icon: IconName;
  order: number;
  subsections?: readonly CommandNavSubsection[];
}

export interface VisibleCommandGroup {
  group: CommandNavGroup;
  items: readonly CommandNavItem[];
  subsections?: readonly {
    subsection: CommandNavSubsection;
    items: readonly CommandNavItem[];
  }[];
}

export interface VisibleCommandNav {
  topItems: readonly CommandNavItem[];
  groups: readonly VisibleCommandGroup[];
  standaloneBottom: readonly CommandNavItem[];
  utilityItems: readonly CommandNavItem[];
}

export interface ActiveCommandMatch {
  item: CommandNavItem;
  groupId?: CommandNavGroupId;
}

export interface CommandNavState {
  expandedGroups: Readonly<Record<string, boolean>>;
  collapsed: boolean;
  scrollOffset: number;
  activeFlyoutGroup: CommandNavGroupId | null;
}
