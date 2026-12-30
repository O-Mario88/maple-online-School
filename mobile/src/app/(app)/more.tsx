import { usePathname } from 'expo-router';
import { useMemo } from 'react';

import { MoreMenu, type MoreSection } from '@/components/shell/MoreMenu';
import { useOptionalPortalMenu } from '@/components/shell/use-teacher-menu';
import { SignInAComputer } from '@/features/auth/quick/SignInAComputer';
import { buildVisibleCommandNav } from '@/features/command/navigation/command-navigation';
import { buildVisibleSchoolNav } from '@/features/school/navigation/school-navigation';
import { useOptionalCanOpen } from '@/lib/access/use-role';
import { DESIGN_DATA } from '@/lib/mock';
import type { NavItem, Portal } from '@/lib/navigation';
import { usePortal } from '@/lib/portal-context';

/** The role under the person's name on the More page. */
const ROLE_LINE: Readonly<Record<Portal, string>> = {
  learner: 'Learner',
  teacher: 'Teacher',
  parent: 'Parent',
  school: 'School admin',
  command: 'Maple Command',
};

type Row = { id: string; label: string; icon: MoreSection['rows'][number]['icon']; href: string };
const rows = (items: readonly Row[]) => items.map((i) => ({ key: i.id, label: i.label, icon: i.icon, href: i.href }));

/** Maple Command's whole menu from its one registry: the top pages, then each group open under its name. */
function commandSections(may: ((href: string) => boolean) | null): MoreSection[] {
  const nav = buildVisibleCommandNav({ design: DESIGN_DATA, showUnavailable: false, may: may ?? undefined });
  return [
    { rows: rows(nav.topItems) },
    ...nav.groups.map((g) => ({
      title: g.group.label,
      rows: rows(g.subsections ? g.subsections.flatMap((s) => s.items) : g.items),
    })),
  ];
}

/** A school's whole menu from its one registry: the top pages, each group under its name, then the rest. */
function schoolSections(may: ((href: string) => boolean) | null): MoreSection[] {
  const nav = buildVisibleSchoolNav({ showUnavailable: false, may: may ?? undefined });
  return [
    { rows: rows(nav.topItems) },
    ...nav.groups.map((g) => ({ title: g.group.label, rows: rows(g.items) })),
    { rows: rows(nav.standaloneItems) },
  ];
}

/** Any other portal's menu: the ungrouped pages first, then each named group (More last) under its name. */
function portalSections(items: readonly NavItem[]): MoreSection[] {
  const toRow = (i: NavItem) => ({ key: i.key, label: i.label, icon: i.icon, href: i.href });
  const groups = new Map<string, NavItem[]>();
  for (const i of items) if (i.group) groups.set(i.group, [...(groups.get(i.group) ?? []), i]);
  const named = [...groups.entries()].sort(([a], [b]) => Number(a === 'More') - Number(b === 'More'));
  return [
    { rows: items.filter((i) => !i.group).map(toRow) },
    ...named.map(([title, list]) => ({ title, rows: list.map(toRow) })),
  ];
}

/**
 * On phones: the whole of the portal's menu, in the look Edwin chose on 30 Dec 2026 (MoreMenu). Every portal shows
 * every page its menu holds, so this page is the one place to reach any of them.
 */
export default function MoreScreen() {
  const { portal } = usePortal();
  const path = usePathname();
  const may = useOptionalCanOpen();
  // A teacher's list keeps to the workspace they chose and what their roles there carry, like the menu.
  const items = useOptionalPortalMenu(portal);
  const sections = useMemo(() => {
    if (portal === 'command') return commandSections(may);
    if (portal === 'school') return schoolSections(may);
    return portalSections(items);
  }, [portal, may, items]);
  return <MoreMenu role={ROLE_LINE[portal]} sections={sections} path={path} footer={DESIGN_DATA ? null : <SignInAComputer />} />;
}
