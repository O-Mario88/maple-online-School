/**
 * The For Schools feature strip (Dec 2026 reference): six tiles, each an icon on its tint with a title and
 * a line. Beside the side columns all six sit in one row at the reference's widths, split by rules.
 */
import { Fragment } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { ControlHeight, IconSize, Maple, Radii, Space, TypeScale } from '@/constants/maple';

import { CARD_SHADOW } from '../palette';
import type { SchoolsFeature, Tint } from './schools';

const TILE = ControlHeight.large;
/** A feature's width in the one-row strip, and the rule between features (the reference at 1920 wide). */
const FEATURE_WIDTH = 214;
const RULE_HEIGHT = 40;
/** One feature to a row on narrow phones and two on wider ones; three to a row from 1024. */
const PHONE_TILE = 260;
const THIRD = '30%';
const TINTS: Record<Tint, { color: string; ground: string }> = {
  blue: { color: Maple.blueText, ground: Maple.blueSoft },
  red: { color: Maple.errorText, ground: Maple.errorSoft },
  green: { color: Maple.successText, ground: Maple.successSoft },
  orange: { color: Maple.warningText, ground: Maple.warningSoft },
};

function Feature({ feature, style }: { feature: SchoolsFeature; style: object }) {
  const tint = TINTS[feature.tint];
  return (
    <View style={style}>
      <View style={[s.tile, { backgroundColor: tint.ground }]}>
        <Icon name={feature.icon} size={IconSize.section} color={tint.color} />
      </View>
      <View style={s.text}>
        <Text style={s.title}>{feature.title}</Text>
        <Text style={s.detail}>{feature.detail}</Text>
      </View>
    </View>
  );
}

/** All six in a row beside the side columns, three to a row on narrower wide screens, one or two on phones. */
export function SchoolsFeatures({ features, wide, side }: { features: readonly SchoolsFeature[]; wide: boolean; side: boolean }) {
  if (side) {
    return (
      <View style={[s.row, CARD_SHADOW]}>
        {features.map((f, i) => (
          <Fragment key={f.title}>
            {i > 0 ? <View style={s.rule} /> : null}
            <Feature feature={f} style={s.featureRow} />
          </Fragment>
        ))}
      </View>
    );
  }
  return (
    <View style={[s.strip, CARD_SHADOW]}>
      {features.map((f) => (
        <Feature key={f.title} feature={f} style={wide ? s.featureThird : s.featurePhone} />
      ))}
    </View>
  );
}

const feature = { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingVertical: Space.xs } as const;

const s = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: Space.md,
    paddingLeft: Space.xxxl,
    paddingRight: Space.xl,
    paddingVertical: Space.xxs,
    borderRadius: Radii.panel,
    backgroundColor: Maple.surface,
  },
  rule: { width: 1, height: RULE_HEIGHT, backgroundColor: Maple.border },
  featureRow: { ...feature, width: FEATURE_WIDTH },
  strip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: Space.sm,
    columnGap: Space.lg,
    paddingHorizontal: Space.lg,
    paddingVertical: Space.md,
    borderRadius: Radii.panel,
    backgroundColor: Maple.surface,
  },
  featureThird: { ...feature, flexGrow: 1, flexBasis: THIRD },
  featurePhone: { ...feature, flexGrow: 1, flexBasis: PHONE_TILE },
  tile: { width: TILE, height: TILE, borderRadius: Radii.card, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, minWidth: 0 },
  title: { ...TypeScale.label, fontWeight: '700', color: Maple.navy },
  detail: { ...TypeScale.meta, color: Maple.secondary },
});
