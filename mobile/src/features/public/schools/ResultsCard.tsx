/**
 * The For Schools results card (Dec 2026 reference): the figures the API works out from open schools' own
 * records, two to a row, with how many learners and schools are behind them. It only ever draws figures the
 * page was given, so a real build shows nothing until enough learners are behind a result. Its labels keep
 * Maple's 13px floor, so it is a little wider and taller than the reference's card.
 */
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { IconSize, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import type { IconName } from '@/lib/icons';

import { CARD_SHADOW } from '../palette';
import { type ResultFigure, resultText, type SchoolsResults } from './schools';

/** The floating card's width and its inset from the hero's lower right (the reference at 1920 wide). */
const CARD_WIDTH = 288;
const CARD_RIGHT = 27;
const CARD_BOTTOM = 14;

const LOOK: Record<ResultFigure['key'], { icon: IconName; color: string }> = {
  rise: { icon: 'chart', color: Maple.successText },
  active: { icon: 'people', color: Maple.blueText },
  passed: { icon: 'cap', color: Maple.blueText },
  attendance: { icon: 'calendar', color: Maple.warningText },
};

function Figure({ figure }: { figure: ResultFigure }) {
  const look = LOOK[figure.key];
  return (
    <View style={s.figure} accessible accessibilityLabel={`${resultText(figure)}: ${figure.label}`}>
      <Icon name={look.icon} size={IconSize.standard} color={look.color} />
      <View style={s.figureText}>
        <Text style={[s.value, figure.key === 'rise' && s.rise]}>{resultText(figure)}</Text>
        <Text style={s.label}>{figure.label}</Text>
      </View>
    </View>
  );
}

/** The card; `floating` lays it at the hero's lower right on wide screens. */
export function ResultsCard({ results, floating }: { results: SchoolsResults; floating: boolean }) {
  return (
    <View style={[s.card, CARD_SHADOW, floating && s.floating]}>
      <Text style={s.title} accessibilityRole="header">
        {results.title}
      </Text>
      <View style={s.figures}>
        {results.figures.map((f) => (
          <Figure key={f.key} figure={f} />
        ))}
      </View>
      <Text style={s.basis}>{results.basis}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  card: { gap: Space.xs, paddingHorizontal: Space.sm, paddingVertical: Space.sm, borderRadius: Radii.card, backgroundColor: Maple.surface },
  floating: { position: 'absolute', right: CARD_RIGHT, bottom: CARD_BOTTOM, width: CARD_WIDTH },
  title: { ...TypeScale.label, fontWeight: '700', color: Maple.navy },
  figures: { flexDirection: 'row', flexWrap: 'wrap', rowGap: Space.xs, columnGap: Space.xs },
  figure: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.xs, flexGrow: 1, flexBasis: '40%' },
  figureText: { flex: 1, minWidth: 0 },
  value: { ...TypeScale.cardTitle, fontWeight: '700', color: Maple.navy },
  rise: { color: Maple.successText },
  label: { ...TypeScale.meta, color: Maple.secondary },
  basis: { ...TypeScale.meta, color: Maple.secondary },
});
