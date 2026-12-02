/** The For Schools feature strip (Dec 2026 reference): six tiles, each an icon on its tint with a title and a line. */
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { IconSize, Maple, Radii, Space, TypeScale } from '@/constants/maple';

import { CARD_SHADOW } from '../palette';
import type { SchoolsFeature, Tint } from './schools';

const TILE = 44;
/** One feature to a row on narrow phones and two on wider ones; three to a row from 1024, all six from 1280. */
const PHONE_TILE = 260;
const THIRD = '30%';
const SIXTH = '14%';
const TINTS: Record<Tint, { color: string; ground: string }> = {
  blue: { color: Maple.blueText, ground: Maple.blueSoft },
  red: { color: Maple.errorText, ground: Maple.errorSoft },
  green: { color: Maple.successText, ground: Maple.successSoft },
  orange: { color: Maple.warningText, ground: Maple.warningSoft },
};

/** All six in a row beside the side columns, three to a row on narrower wide screens, one or two on phones. */
export function SchoolsFeatures({ features, wide, side }: { features: readonly SchoolsFeature[]; wide: boolean; side: boolean }) {
  const tileStyle = side ? s.featureSixth : wide ? s.featureThird : s.featurePhone;
  return (
    <View style={[s.strip, CARD_SHADOW]}>
      {features.map((f) => {
        const tint = TINTS[f.tint];
        return (
          <View key={f.title} style={tileStyle}>
            <View style={[s.tile, { backgroundColor: tint.ground }]}>
              <Icon name={f.icon} size={IconSize.section - 2} color={tint.color} />
            </View>
            <View style={s.text}>
              <Text style={s.title}>{f.title}</Text>
              <Text style={s.detail}>{f.detail}</Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

const feature = { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingVertical: Space.xs } as const;

const s = StyleSheet.create({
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
  featureSixth: { ...feature, flexGrow: 1, flexBasis: SIXTH },
  featureThird: { ...feature, flexGrow: 1, flexBasis: THIRD },
  featurePhone: { ...feature, flexGrow: 1, flexBasis: PHONE_TILE },
  tile: { width: TILE, height: TILE, borderRadius: Radii.card, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, minWidth: 0 },
  title: { ...TypeScale.label, fontWeight: '700', color: Maple.navy },
  detail: { ...TypeScale.meta, color: Maple.secondary },
});
