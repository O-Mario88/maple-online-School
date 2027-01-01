/**
 * The row at the top of the pages a menu item holds (lib/navigation `sections`): which of them this is, and the way to
 * the others. My Plan, Progress and Career Compass share one (Edwin, 1 Jan 2027). On a phone each has its icon over its
 * name, so the three fit.
 */
import { type Href } from 'expo-router';
import { Fragment } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Tap, useShell } from '@/components/ui';
import { IconSize, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { HIDDEN } from '@/lib/hidden';
import type { IconName } from '@/lib/icons';
import { openMenuPage } from '@/lib/menu-nav';
import { navFor, sectionsOf } from '@/lib/navigation';
import { useOptionalPortal } from '@/lib/portal-context';

export interface SectionTab {
  readonly key: string;
  readonly label: string;
  readonly icon: IconName;
}

interface SectionTabsProps<T extends SectionTab> {
  /** What the row is, for a screen reader: "My Plan pages". */
  name: string;
  tabs: readonly T[];
  open: string;
  onOpen: (tab: T) => void;
  /** Arrows between them, where one leads to the next. */
  steps?: boolean;
}

export function SectionTabs<T extends SectionTab>({ name, tabs, open, onOpen, steps = false }: SectionTabsProps<T>) {
  const { wide } = useShell();
  return (
    <View style={[s.row, wide && s.rowWide]} accessibilityRole="tablist" accessibilityLabel={name}>
      {tabs.map((t, i) => {
        const on = t.key === open;
        return (
          <Fragment key={t.key}>
            {steps && i > 0 ? (
              <View style={s.step} {...HIDDEN}>
                <Icon name="chevronRight" size={wide ? IconSize.inline : IconSize.inline - 4} color={Maple.muted} />
              </View>
            ) : null}
            <Tap role="tab" selected={on} onPress={() => onOpen(t)} style={[s.tab, wide && s.tabWide, on && s.tabOn]} hoverStyle={on ? undefined : s.hover}>
              <Icon name={t.icon} size={IconSize.inline + (wide ? 2 : 1)} color={on ? Maple.white : Maple.navy} />
              <Text style={[wide ? s.nameWide : s.name, on && s.nameOn]}>{t.label}</Text>
            </Tap>
          </Fragment>
        );
      })}
    </View>
  );
}

/** My Plan's three pages, from the learner's menu. Another role reading one of these pages has no My Plan, so no row. */
export function PlanPages({ open }: { open: 'plan' | 'progress' | 'careers' }) {
  const portal = useOptionalPortal();
  if (portal !== 'learner') return null;
  return <SectionTabs name="My Plan pages" tabs={sectionsOf(navFor('learner'), 'plan')} open={open} onOpen={(t) => openMenuPage(t.href as Href)} steps />;
}

const s = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'stretch',
    padding: Space.xxs,
    backgroundColor: Maple.white,
    borderWidth: 1,
    borderColor: Maple.border,
    borderRadius: Radii.tile,
  },
  rowWide: { flexWrap: 'nowrap', padding: Space.xs - 2, gap: Space.xs - 2 },
  step: { justifyContent: 'center' },
  // As wide as its words on a phone, so "Career Compass" gets the room it needs; very large letters take a second line of tabs.
  tab: { flexGrow: 1, flexShrink: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center', gap: 3, paddingVertical: 7, paddingHorizontal: Space.xxs, borderRadius: Radii.controlLarge },
  tabWide: { flexBasis: 0, flexDirection: 'row', gap: Space.xs, paddingVertical: Space.sm, paddingHorizontal: Space.sm },
  tabOn: { backgroundColor: Maple.blue },
  hover: { backgroundColor: Maple.blueSoft },
  name: { ...TypeScale.meta, fontWeight: '600', color: Maple.navy, textAlign: 'center' },
  nameWide: { ...TypeScale.button, color: Maple.navy, textAlign: 'center' },
  nameOn: { color: Maple.white },
});
