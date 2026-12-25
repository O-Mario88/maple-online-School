/** The row of tabs along the bottom of a page's head card. On a phone it is wider than the card, so the open tab is brought into it. */
import { type ComponentRef, useRef } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Tap } from '@/components/ui';
import { ControlHeight, Maple, Radii, Space, TabIndicator, TypeScale } from '@/constants/maple';

import { Count } from './squads-parts';

/** How much of the tab before the open one stays in sight. */
const TAB_PEEK = 48;

interface TabStripProps<K extends string> {
  readonly says: string;
  readonly tabs: readonly { readonly key: K; readonly label: string; readonly count?: number }[];
  readonly value: K;
  readonly onChange: (key: K) => void;
}

export function TabStrip<K extends string>({ says, tabs, value, onChange }: TabStripProps<K>) {
  const strip = useRef<ComponentRef<typeof ScrollView>>(null);
  const showTab = (left: number) => strip.current?.scrollTo({ x: Math.max(0, left - TAB_PEEK), animated: false });
  return (
    <ScrollView ref={strip} horizontal showsHorizontalScrollIndicator={false} style={styles.tabs} contentContainerStyle={styles.tabRow} accessibilityRole="tablist" accessibilityLabel={says}>
      {tabs.map((t, i) => {
        const on = t.key === value;
        const count = t.count ?? 0;
        return (
          <View key={on ? `${t.key}-on` : t.key} style={styles.tabCell} onLayout={on ? (e) => showTab(e.nativeEvent.layout.x) : undefined}>
            {i > 0 ? <View style={styles.divider} /> : null}
            <Tap role="tab" selected={on} onPress={() => onChange(t.key)} label={count > 0 ? `${t.label}, ${count} waiting` : t.label} style={styles.tab}>
              <Text style={[styles.tabText, on && styles.tabTextOn]}>{t.label}</Text>
              {count > 0 ? <Count n={count} /> : null}
              {on ? <View style={styles.tabUnder} /> : null}
            </Tap>
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  tabs: { flexGrow: 0, marginHorizontal: -Space.md, borderTopWidth: 1, borderTopColor: Maple.border },
  tabRow: { paddingHorizontal: Space.xs },
  tabCell: { flexDirection: 'row', alignItems: 'center' },
  divider: { width: 1, height: 20, backgroundColor: Maple.border },
  tab: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, minHeight: ControlHeight.large, paddingHorizontal: Space.xl },
  tabText: { ...TypeScale.body, fontWeight: '500', color: Maple.secondary },
  tabTextOn: { fontWeight: '700', color: Maple.navy },
  tabUnder: { position: 'absolute', left: Space.md, right: Space.md, bottom: 0, height: TabIndicator.thickness, borderTopLeftRadius: Radii.control, borderTopRightRadius: Radii.control, backgroundColor: Maple.navy },
});
