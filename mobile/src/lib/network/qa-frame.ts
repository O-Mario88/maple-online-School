/**
 * The frame Q&A with Learners draws (the Dec 2026 mockups): the teacher's School Network menu under four
 * headings on wide screens, and Home, Classes, Q&A, Messages and More along the bottom of a phone. The
 * links and counts are the teacher's own menu's (live from their teacher space); only the grouping, the
 * icons and the short labels are the design's.
 */
import type { IconName } from '@/lib/icons';

import type { NavItem, NavSection } from './feed';

type Slot = readonly [key: string, label: string, icon: IconName];

const QA_SECTIONS: readonly { title: string; slots: readonly Slot[] }[] = [
  {
    title: 'Teaching',
    slots: [
      ['home', 'Home', 'home'],
      ['classes', 'My Classes', 'people'],
      ['qa', 'Q&A with Learners', 'help'],
      ['projects', 'Projects & Assignments', 'clipboard'],
    ],
  },
  {
    title: 'Resources',
    slots: [
      ['ideas', 'Teaching Ideas', 'bulb'],
      ['resources', 'Resource Library', 'book'],
      ['collaborations', 'Collaborations', 'people'],
    ],
  },
  {
    title: 'Professional Growth',
    slots: [
      ['pd', 'Professional Development', 'chart'],
      ['opportunities', 'Teaching Opportunities', 'briefcase'],
    ],
  },
  {
    title: 'Communication',
    slots: [
      ['events', 'Events', 'calendar'],
      ['messages', 'Messages', 'chat'],
    ],
  },
];

const PHONE_TABS: readonly Slot[] = [
  ['home', 'Home', 'home'],
  ['classes', 'Classes', 'people'],
  ['qa', 'Q&A', 'help'],
  ['messages', 'Messages', 'chat'],
];

function byKey(viewer: readonly NavSection[]): ReadonlyMap<string, NavItem> {
  return new Map(viewer.flatMap((s) => s.items).map((i) => [i.key, i]));
}

function slotItem(items: ReadonlyMap<string, NavItem>, [key, label, icon]: Slot): NavItem[] {
  const own = items.get(key);
  if (!own) return [];
  return [{ key, label, icon, href: own.href, ...(own.count != null ? { count: own.count } : {}) }];
}

/** The wide-screen menu: the teacher's own items under the design's headings, in its order. */
export function qaNav(viewer: readonly NavSection[]): NavSection[] {
  const items = byKey(viewer);
  return QA_SECTIONS.map((s) => ({ title: s.title, items: s.slots.flatMap((slot) => slotItem(items, slot)) }));
}

/** The phone's bottom bar, before its More button. */
export function qaTabs(viewer: readonly NavSection[]): NavItem[] {
  const items = byKey(viewer);
  return PHONE_TABS.flatMap((slot) => slotItem(items, slot));
}
