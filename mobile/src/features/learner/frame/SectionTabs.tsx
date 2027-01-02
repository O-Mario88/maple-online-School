/**
 * The row at the top of the pages a menu item holds (lib/navigation `sections`): which of them this is, and the way to
 * the others. My Plan, Progress and Career Compass share one (Edwin, 1 Jan 2027). It is the platform's own tab bar, as
 * Edwin asked on 2 January 2027: "more professional and consistent with other tabs".
 */
import { type Href } from 'expo-router';

import { Tabs } from '@/components/ui';
import { openMenuPage } from '@/lib/menu-nav';
import { navFor, sectionsOf } from '@/lib/navigation';
import { useOptionalPortal } from '@/lib/portal-context';

export interface SectionTab {
  readonly key: string;
  readonly label: string;
}

interface SectionTabsProps<T extends SectionTab> {
  /** What the row is, for a screen reader: "My Plan pages". */
  name: string;
  tabs: readonly T[];
  open: string;
  onOpen: (tab: T) => void;
}

export function SectionTabs<T extends SectionTab>({ name, tabs, open, onOpen }: SectionTabsProps<T>) {
  const show = (key: string) => {
    const tab = tabs.find((t) => t.key === key);
    if (tab) onOpen(tab);
  };
  return <Tabs label={name} items={tabs.map(({ key, label }) => ({ key, label }))} active={open} onChange={show} scroll />;
}

/** My Plan's three pages, from the learner's menu. Another role reading one of these pages has no My Plan, so no row. */
export function PlanPages({ open }: { open: 'plan' | 'progress' | 'careers' }) {
  const portal = useOptionalPortal();
  if (portal !== 'learner') return null;
  return <SectionTabs name="My Plan pages" tabs={sectionsOf(navFor('learner'), 'plan')} open={open} onOpen={(t) => openMenuPage(t.href as Href)} />;
}
