/**
 * The For Schools trusted strip (Dec 2026 reference): its heading, then the curriculum boards Maple
 * teaches and the schools listed on the School Network, each a crest with its name and its country or
 * town, and a link to see them all. Every item comes from the API; nothing is claimed beyond them.
 */
import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Tap } from '@/components/ui';
import { ControlHeight, IconSize, Maple, Radii, Space, TypeScale } from '@/constants/maple';

import { CARD_SHADOW } from '../palette';
import type { SchoolsTrusted, TrustedItem } from './schools';

const CREST = ControlHeight.standard;
/**
 * The heading's width beside the items, and the rule's height (the reference at 1920 wide). Beside the
 * heading the items keep to one row: those that don't fit wrap out of sight, and View all lists them all.
 */
const HEADING_WIDTH = 330;
const RULE_HEIGHT = 44;

const LOOK: Record<TrustedItem['kind'], { icon: 'book' | 'building'; color: string; ground: string }> = {
  curriculum: { icon: 'book', color: Maple.blueText, ground: Maple.blueSoft },
  school: { icon: 'building', color: Maple.successText, ground: Maple.successSoft },
};

function Item({ item }: { item: TrustedItem }) {
  const look = LOOK[item.kind];
  return (
    <View style={s.item} accessible accessibilityLabel={`${item.name}, ${item.detail}`}>
      <View style={[s.crest, { backgroundColor: look.ground }]}>
        <Icon name={look.icon} size={IconSize.standard} color={look.color} />
      </View>
      <View>
        <Text style={s.name}>{item.name}</Text>
        <Text style={s.detail}>{item.detail}</Text>
      </View>
    </View>
  );
}

export function TrustedStrip({ trusted, side }: { trusted: SchoolsTrusted; side: boolean }) {
  const viewAll = trusted.viewAll;
  return (
    <View style={[side ? s.row : s.stack, CARD_SHADOW]}>
      <View style={side ? s.headingSide : s.heading}>
        <Text style={s.title} accessibilityRole="header">
          {trusted.title}
        </Text>
        <Text style={s.sub}>{trusted.sub}</Text>
      </View>
      {side ? <View style={s.rule} /> : null}
      <View style={[s.items, side && s.oneRow]}>
        {trusted.items.map((i) => (
          <Item key={`${i.kind}-${i.name}-${i.detail}`} item={i} />
        ))}
      </View>
      {viewAll ? (
        <Tap role="link" label={viewAll.label} onPress={() => router.push(viewAll.href)} style={s.viewAll}>
          <Text style={s.viewAllText}>{viewAll.label}</Text>
          <Icon name="arrowRight" size={IconSize.inline} color={Maple.blueText} />
        </Tap>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xxl,
    paddingLeft: Space.xxxl,
    paddingRight: Space.xl,
    paddingVertical: Space.xxs,
    borderRadius: Radii.panel,
    backgroundColor: Maple.surface,
  },
  stack: { gap: Space.md, padding: Space.lg, borderRadius: Radii.panel, backgroundColor: Maple.surface },
  heading: { gap: Space.xxs },
  headingSide: { width: HEADING_WIDTH },
  title: { ...TypeScale.cardTitle, fontWeight: '700', color: Maple.navy },
  sub: { ...TypeScale.meta, color: Maple.secondary },
  rule: { width: 1, height: RULE_HEIGHT, backgroundColor: Maple.border },
  items: { flex: 1, minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', rowGap: Space.sm, columnGap: Space.xxl },
  oneRow: { height: CREST, overflow: 'hidden' },
  item: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  crest: { width: CREST, height: CREST, borderRadius: Radii.pill, alignItems: 'center', justifyContent: 'center' },
  name: { ...TypeScale.label, fontWeight: '700', color: Maple.navy },
  detail: { ...TypeScale.meta, color: Maple.secondary },
  viewAll: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs, alignSelf: 'center' },
  viewAllText: { ...TypeScale.label, color: Maple.blueText },
});
