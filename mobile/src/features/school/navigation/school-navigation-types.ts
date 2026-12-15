import type { IconName } from '@/lib/icons';

export type SchoolNavStatus = 'available' | 'unavailable' | 'restricted';

export type SchoolNavGroupId =
  | 'people-admissions'
  | 'academics'
  | 'finance'
  | 'accounting'
  | 'school-management'
  | 'administration';

export interface SchoolNavItem {
  /** Permanent unique identifier. */
  id: string;
  /** Approved standardised display name. */
  label: string;
  /** Canonical destination path (unique among all available items). */
  href: string;
  /** Expandable parent group, or undefined for top-level / standalone items. */
  parent?: SchoolNavGroupId;
  /** Approved Maple icon name. */
  icon: IconName;
  /** Availability state. */
  status: SchoolNavStatus;
  /** Existing access-rule path used for role checks (defaults to href). */
  permission?: string;
  /** Historical or alternate labels kept searchable without creating duplicate menu entries. */
  aliases?: readonly string[];
  /** Display order within its group or section. */
  order: number;
  /** Explanation shown when unavailable destinations are displayed in dev tracking. */
  unavailableReason?: string;
}

export interface SchoolNavGroup {
  id: SchoolNavGroupId;
  label: string;
  icon: IconName;
  order: number;
}

export interface VisibleSchoolGroup {
  group: SchoolNavGroup;
  items: readonly SchoolNavItem[];
}

export interface VisibleSchoolNav {
  topItems: readonly SchoolNavItem[];
  groups: readonly VisibleSchoolGroup[];
  standaloneItems: readonly SchoolNavItem[];
}

export interface ActiveSchoolMatch {
  item: SchoolNavItem;
  groupId?: SchoolNavGroupId;
}

export interface SchoolNavState {
  expandedGroups: Readonly<Record<string, boolean>>;
  collapsed: boolean;
  scrollOffset: number;
  activeFlyoutGroup: SchoolNavGroupId | null;
}
