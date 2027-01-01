import { Platform, StyleSheet } from 'react-native';

import { ControlHeight, Maple, MarkTile, Radii, Space, TypeScale } from '@/constants/maple';

/** The web draws its own focus ring (global.css); a text box needs no second outline. */
const noOutline = Platform.select({ web: { outlineStyle: 'none' } as object, default: {} });

/** What the activity page's cards, text and boxes share: the Accounting page's card and type. */
export const ui = StyleSheet.create({
  card: { padding: Space.md, gap: Space.sm, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  cardWide: { padding: Space.lg },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  title: { ...TypeScale.cardTitle, fontWeight: '700', color: Maple.navy, flexShrink: 1 },
  label: { ...TypeScale.label, fontWeight: '600', color: Maple.navy },
  text: { ...TypeScale.bodySecondary, color: Maple.body },
  quiet: { ...TypeScale.meta, color: Maple.secondary },
  strong: { ...TypeScale.bodySecondary, fontWeight: '600', color: Maple.navy },
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Space.sm, flexWrap: 'wrap' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.xs },
  grow: { flex: 1, minWidth: 0 },
  /** A card's heading beside its buttons: it keeps this much room, so buttons too wide for it go to the next line. */
  headingRoom: { flex: 1, minWidth: 128 },
  line: { borderTopWidth: 1, borderTopColor: Maple.border },
  stack: { gap: Space.sm },
  stackTight: { gap: Space.xxs },
  input: { ...TypeScale.bodySecondary, minHeight: ControlHeight.touch, paddingHorizontal: Space.sm, paddingVertical: Space.xs, borderRadius: Radii.controlLarge, borderWidth: 1, borderColor: Maple.borderStrong, backgroundColor: Maple.surface, color: Maple.navy, ...noOutline },
  inputTall: { minHeight: 76, textAlignVertical: 'top' },
  inputOff: { backgroundColor: Maple.subtle, color: Maple.body },
  number: { width: 28, height: 28, borderRadius: Radii.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: Maple.navy },
  numberText: { ...TypeScale.label, fontWeight: '700', color: Maple.white },
  chip: { paddingHorizontal: Space.sm, paddingVertical: 2, borderRadius: Radii.pill },
  chipText: { ...TypeScale.meta, fontWeight: '600' },
  link: { ...TypeScale.label, fontWeight: '600', color: Maple.blueText },
  error: { ...TypeScale.meta, color: Maple.errorText },
});

export const TONES = {
  good: { fg: Maple.successText, bg: Maple.successSoft },
  warning: { fg: MarkTile.gold.fg, bg: Maple.goldSoft },
  neutral: { fg: Maple.secondary, bg: Maple.blueSelected },
  info: { fg: Maple.white, bg: Maple.blue },
} as const;
