/**
 * The About page's three cards as the design draws them: Our Mission on pale blue, Our Vision on cream,
 * and Our Values with each value's icon over its name.
 */
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { IconSize, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import type { IconName } from '@/lib/icons';

import { ACCENT } from './AboutHero';
import type { AboutPage, AboutWords } from './about';

const TILE = 44;

function WordsCard({ words, icon, ink, ground, wide }: { words: AboutWords; icon: IconName; ink: string; ground: string; wide: boolean }) {
  return (
    <View style={[s.card, wide && s.cardWide, { backgroundColor: ground }]}>
      <Icon name={icon} size={IconSize.feature} color={ink} />
      <View style={s.grow}>
        <Text style={s.title} accessibilityRole="header">
          {words.title}
        </Text>
        <Text style={s.body}>{words.body}</Text>
      </View>
    </View>
  );
}

export function AboutStory({ page, wide }: { page: AboutPage; wide: boolean }) {
  const values = page.values.items;
  return (
    <View style={[s.row, wide && s.rowWide]}>
      <WordsCard words={page.mission} icon="target" ink={Maple.blue} ground={Maple.blueSoft} wide={wide} />
      <WordsCard words={page.vision} icon="flag" ink={ACCENT} ground={Maple.goldTint} wide={wide} />
      {values.length > 0 ? (
        <View style={[s.card, s.values, wide && s.valuesWide]}>
          <View style={s.valuesHead}>
            <Icon name="diamond" size={IconSize.feature} color={Maple.blue} />
            <Text style={s.title} accessibilityRole="header">
              {page.values.title}
            </Text>
          </View>
          <View style={s.valueRow}>
            {values.map((v, i) => (
              <View key={v.label} style={[s.value, wide ? s.valueWide : s.valuePhone, wide && i > 0 && s.valueRule]}>
                <View style={s.tile}>
                  <Icon name={v.icon} size={IconSize.section} color={Maple.blue} />
                </View>
                <Text style={s.valueLabel}>{v.label}</Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  row: { gap: Space.md },
  rowWide: { flexDirection: 'row', alignItems: 'stretch', gap: Space.xl },
  card: { flexDirection: 'row', gap: Space.md, padding: Space.xl, borderRadius: Radii.panel },
  cardWide: { flex: 1, minWidth: 0 },
  grow: { flex: 1, minWidth: 0, gap: Space.xs },
  title: { ...TypeScale.sectionTitle, color: Maple.navy },
  body: { ...TypeScale.bodySecondary, color: Maple.body },
  values: { flexDirection: 'column', backgroundColor: Maple.blueSoft },
  valuesWide: { flex: 1.3, minWidth: 0 },
  valuesHead: { flexDirection: 'row', alignItems: 'center', gap: Space.md },
  valueRow: { flexDirection: 'row', flexWrap: 'wrap', rowGap: Space.md },
  value: { alignItems: 'center', gap: Space.xs, paddingHorizontal: Space.xs },
  valueWide: { flex: 1, minWidth: 0 },
  valuePhone: { width: '33.33%' },
  valueRule: { borderLeftWidth: 1, borderLeftColor: Maple.blueLine },
  tile: { width: TILE, height: TILE, alignItems: 'center', justifyContent: 'center' },
  valueLabel: { ...TypeScale.meta, fontWeight: '600', color: Maple.navy, textAlign: 'center' },
});
