import { StyleSheet } from 'react-native';

import { ControlHeight, Maple, Radii, Space, TypeScale } from '@/constants/maple';

/** What the workspace's cards share. */
export const card = StyleSheet.create({
  card: { padding: Space.sm, gap: Space.xs, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  title: { ...TypeScale.cardTitle, fontWeight: '700', color: Maple.navy },
  name: { ...TypeScale.label, fontWeight: '600', color: Maple.navy },
  text: { ...TypeScale.meta, color: Maple.body },
  quiet: { ...TypeScale.meta, color: Maple.secondary },
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  line: { borderTopWidth: 1, borderTopColor: Maple.border },
  grow: { flex: 1, minWidth: 0 },
  small: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Space.xxs, minHeight: ControlHeight.compact, paddingHorizontal: Space.sm, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  smallText: { ...TypeScale.meta, fontWeight: '600', color: Maple.navy },
  smallOn: { borderColor: Maple.blue, backgroundColor: Maple.blue },
  smallTextOn: { color: Maple.white },
  big: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Space.xs, minHeight: ControlHeight.standard, paddingHorizontal: Space.md, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.blue, backgroundColor: Maple.blue },
  bigText: { ...TypeScale.button, color: Maple.white },
  bigOff: { borderColor: Maple.disabledBorder, backgroundColor: Maple.disabledSurface },
  bigTextOff: { color: Maple.secondary },
  bigQuiet: { borderColor: Maple.borderStrong, backgroundColor: Maple.surface },
  bigTextQuiet: { color: Maple.navy },
  note: { padding: Space.sm, gap: Space.xs, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.blueSoft },
});
