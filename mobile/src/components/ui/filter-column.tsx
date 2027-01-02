/**
 * The rows of a page's filter column, as the Library Edwin approved draws them (30 Dec 2026): grouped lists to browse by,
 * beside what they narrow on a laptop, in a small box on a phone. The Library and both video pages share them.
 */
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import type { IconName } from '@/lib/icons';

/** The width of the column beside the results on a laptop, and the room between them. */
export const FILTER_COLUMN = 264;
export const FILTER_COLUMN_GAP = 28;

interface FilterRowProps {
  label: string;
  on: boolean;
  onPress: () => void;
  count?: number;
  icon?: IconName;
  /** A topic under its subject. */
  nested?: boolean;
}

export function FilterRow({ label, on, onPress, count, icon, nested = false }: FilterRowProps) {
  return (
    <Pressable
      onPress={onPress}
      style={({ hovered }: { hovered?: boolean }) => [styles.row, nested && styles.nested, hovered && !on && styles.rowHover, on && styles.rowOn]}
      // Read by its words and count as shown, so voice control finds "Mathematics 12" by what is on screen.
      accessibilityRole="button"
      accessibilityState={{ selected: on }}>
      {icon ? <Icon name={icon} size={16} color={on ? Maple.navy : Maple.secondary} /> : null}
      <Text style={[styles.rowText, nested && styles.nestedText, on && styles.rowTextOn]} numberOfLines={1}>
        {label}
      </Text>
      {count === undefined ? null : <Text style={[styles.count, on && styles.rowTextOn]}>{count.toLocaleString('en-US')}</Text>}
    </Pressable>
  );
}

export function FilterGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.group}>
      <Text style={styles.groupTitle} accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: 2, paddingTop: Space.sm, borderTopWidth: 1, borderTopColor: Maple.border },
  groupTitle: { ...TypeScale.label, marginBottom: 4, paddingHorizontal: Space.xs, fontWeight: '700', color: Maple.navy },
  row: { minHeight: 38, flexDirection: 'row', alignItems: 'center', gap: Space.xs, paddingHorizontal: Space.xs, borderRadius: Radii.control },
  rowHover: { backgroundColor: Maple.subtle },
  rowOn: { backgroundColor: Maple.blueSelected },
  nested: { minHeight: 34, marginLeft: Space.md, paddingLeft: Space.sm, borderLeftWidth: 2, borderLeftColor: Maple.border, borderRadius: 0, borderTopRightRadius: Radii.control, borderBottomRightRadius: Radii.control },
  rowText: { ...TypeScale.bodySecondary, flex: 1, color: Maple.body },
  nestedText: { ...TypeScale.meta },
  rowTextOn: { fontWeight: '700', color: Maple.navy },
  count: { ...TypeScale.meta, color: Maple.secondary, fontVariant: ['tabular-nums'] },
});
