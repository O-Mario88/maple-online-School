/**
 * The top of the For Teachers page as the design draws it: the navy hero with the photo on its right
 * (faded into the navy) and the highlights beside the words, then the white feature strip overlapping
 * the hero's foot. There is no earnings card and no video button: Maple has no record behind them.
 */
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { IconSize, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { Overlay } from '@/constants/palette';
import { PAGE_TITLE } from '@/lib/fonts/type';

import { CARD_SHADOW } from '../palette';
import { ACCENT, type Gutter, LinkButton, STATS_OVERLAP } from '../about/AboutHero';
import type { TeachersCard, TeachersPage } from './teachers';

const PHONE_PHOTO_HEIGHT = 220;
const TILE = 52;
const COPY_MAX = 600;
const HIGHLIGHTS_MIN = 240;

function Highlights({ items, wide }: { items: readonly string[]; wide: boolean }) {
  if (items.length === 0) return null;
  return (
    <View style={wide ? s.highlightsWide : s.highlightsPhone}>
      {items.map((h) => (
        <View key={h} style={s.highlight}>
          <Icon name="check" size={IconSize.inline} color={Maple.white} />
          <Text style={s.highlightText}>{h}</Text>
        </View>
      ))}
    </View>
  );
}

export function TeachersHero({ page, wide, gutter }: { page: TeachersPage; wide: boolean; gutter: Gutter }) {
  const lifted = page.features.length > 0;
  return (
    <View style={[s.hero, lifted && s.heroLifted]}>
      <LinearGradient colors={[Maple.navyDeep, Maple.navyDeep, Maple.blue]} locations={[0, 0.55, 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      {page.photo ? (
        <View style={wide ? s.photoWide : s.photoPhone}>
          <Image decorative source={page.photo} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="center" />
          <LinearGradient
            colors={wide ? [Maple.navyDeep, Overlay.tint0B1A3FA0] : [Overlay.tint0B1A3FA0, Maple.navyDeep]}
            start={wide ? { x: 0, y: 0.5 } : { x: 0.5, y: 0.55 }}
            end={wide ? { x: 0.35, y: 0.5 } : { x: 0.5, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
        </View>
      ) : null}
      <View style={[wide ? s.row : s.copyPhone, { paddingLeft: gutter.left, paddingRight: gutter.right }]}>
        <View style={wide ? s.copyWide : null}>
          <View style={s.eyebrow}>
            <Icon name="cap" size={IconSize.inline} color={ACCENT} />
            <Text style={s.eyebrowText}>{page.eyebrow.toUpperCase()}</Text>
          </View>
          <Text style={wide ? s.title : s.titlePhone} {...PAGE_TITLE}>
            {page.headline.lead}
            {'\n'}
            {page.headline.pre}
            <Text style={s.accent}>{page.headline.accent}</Text>
          </Text>
          <Text style={wide ? s.sub : s.subPhone}>{page.sub}</Text>
          {!wide ? <Highlights items={page.highlights} wide={false} /> : null}
          {page.cta || page.second ? (
            <View style={s.ctas}>
              {page.cta ? <LinkButton link={page.cta} kind="accent" /> : null}
              {page.second ? <LinkButton link={page.second} kind="outline" /> : null}
            </View>
          ) : null}
        </View>
        {wide ? <Highlights items={page.highlights} wide /> : null}
      </View>
    </View>
  );
}

function Feature({ card, ruled, wide }: { card: TeachersCard; ruled: boolean; wide: boolean }) {
  return (
    <View style={[s.feature, wide ? s.featureWide : s.featurePhone, ruled && (wide ? s.ruleLeft : s.ruleTop)]}>
      <View style={s.tile}>
        <Icon name={card.icon} size={IconSize.feature} color={Maple.blue} />
      </View>
      <View style={s.featureText}>
        <Text style={s.featureTitle}>{card.title}</Text>
        <Text style={s.featureBody}>{card.body}</Text>
      </View>
    </View>
  );
}

/** What a teacher gets, in one white strip; left out when Maple lists nothing. */
export function TeachersFeatures({ features, wide }: { features: readonly TeachersCard[]; wide: boolean }) {
  if (features.length === 0) return null;
  return (
    <View style={[s.strip, wide && s.stripWide]}>
      {features.map((f, i) => (
        <Feature key={f.title} card={f} ruled={i > 0} wide={wide} />
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  hero: { overflow: 'hidden', backgroundColor: Maple.navyDeep },
  heroLifted: { paddingBottom: STATS_OVERLAP },
  photoWide: { position: 'absolute', top: 0, bottom: 0, right: 0, width: '50%' },
  photoPhone: { width: '100%', height: PHONE_PHOTO_HEIGHT },
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.xxxl, paddingTop: Space.xxxl, paddingBottom: Space.huge },
  copyPhone: { paddingTop: Space.xs, paddingBottom: Space.xl },
  copyWide: { flexShrink: 1, maxWidth: COPY_MAX, gap: Space.xs },
  eyebrow: {
    flexDirection: 'row',
    alignSelf: 'flex-start',
    alignItems: 'center',
    gap: Space.xs,
    marginBottom: Space.xs,
    paddingVertical: Space.xxs,
    paddingHorizontal: Space.sm,
    borderRadius: Radii.pill,
    borderWidth: 1,
    borderColor: Maple.onBlueLine,
    backgroundColor: Maple.onBlueTint,
  },
  eyebrowText: { ...TypeScale.eyebrow, color: Maple.white },
  title: { ...TypeScale.displayTitle, color: Maple.white },
  titlePhone: { ...TypeScale.displayTitlePhone, color: Maple.white },
  accent: { color: ACCENT },
  sub: { ...TypeScale.lead, color: Maple.white, marginTop: Space.xs },
  subPhone: { ...TypeScale.bodySecondary, color: Maple.onBlueMuted, marginTop: Space.xs },
  highlightsWide: { minWidth: HIGHLIGHTS_MIN, gap: Space.sm },
  highlightsPhone: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs, marginTop: Space.md },
  highlight: {
    flexDirection: 'row',
    alignSelf: 'flex-start',
    alignItems: 'center',
    gap: Space.xs,
    paddingVertical: Space.xs,
    paddingHorizontal: Space.md,
    borderRadius: Radii.pill,
    borderWidth: 1,
    borderColor: Maple.onBlueLine,
    backgroundColor: Maple.onBlueTint,
  },
  highlightText: { ...TypeScale.label, color: Maple.white },
  ctas: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm, marginTop: Space.lg },
  strip: { width: '100%', marginTop: -STATS_OVERLAP, borderRadius: Radii.panel, backgroundColor: Maple.surface, ...CARD_SHADOW },
  stripWide: { flexDirection: 'row', paddingVertical: Space.lg, paddingHorizontal: Space.xs },
  feature: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  featureWide: { flex: 1, minWidth: 0, paddingHorizontal: Space.md },
  featurePhone: { padding: Space.md },
  ruleLeft: { borderLeftWidth: 1, borderLeftColor: Maple.border },
  ruleTop: { borderTopWidth: 1, borderTopColor: Maple.border },
  tile: { width: TILE, height: TILE, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.card, backgroundColor: Maple.blueSoft },
  featureText: { flexShrink: 1 },
  featureTitle: { ...TypeScale.cardTitle, color: Maple.navy },
  featureBody: { ...TypeScale.meta, color: Maple.secondary },
});
