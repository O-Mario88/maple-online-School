/**
 * The top of the About page as the design draws it: the navy hero with the photo on its right (faded
 * into the navy), then the white card of Maple's figures overlapping the hero's foot.
 */
import { LinearGradient } from 'expo-linear-gradient';
import { type Href, router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { Tap } from '@/components/ui';
import { ControlHeight, IconSize, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { Overlay, Palette } from '@/constants/palette';
import { PAGE_TITLE } from '@/lib/fonts/type';

import { CARD_SHADOW } from '../palette';
import type { AboutLink, AboutPage, AboutStat } from './about';

/** The design's accent on navy: the headline's last words and each eyebrow's rule. */
export const ACCENT = Palette.orange400b;
/** The stats card rises this far into the hero. */
export const STATS_OVERLAP = Space.huge;
const PHONE_PHOTO_HEIGHT = 220;
const RULE = { width: 24, height: 2 } as const;

/** An eyebrow: a short accent rule, then the words in capitals. */
export function Eyebrow({ text, onNavy = false }: { text: string; onNavy?: boolean }) {
  return (
    <View style={s.eyebrow}>
      <View style={s.rule} />
      <Text style={[s.eyebrowText, { color: onNavy ? Maple.white : Maple.navy }]}>{text.toUpperCase()}</Text>
    </View>
  );
}

const BUTTON_KIND = {
  solid: { style: { backgroundColor: Maple.white }, hover: { backgroundColor: Maple.blueSoft }, text: Maple.navy, arrow: true },
  accent: { style: { backgroundColor: Maple.goldSoft }, hover: { backgroundColor: Maple.goldHover }, text: Maple.navy, arrow: true },
  outline: { style: { borderWidth: 1, borderColor: Maple.white }, hover: { backgroundColor: Maple.onBlueTint }, text: Maple.white, arrow: false },
} as const;

/** A button that opens a Maple page: solid white or Maple's gold (a hero's one main action) with an arrow, or outlined on navy. */
export function LinkButton({ link, kind = 'solid' }: { link: AboutLink; kind?: keyof typeof BUTTON_KIND }) {
  const k = BUTTON_KIND[kind];
  return (
    <Tap role="link" label={link.label} onPress={() => router.push(link.href as Href)} style={[s.button, k.style]} hoverStyle={k.hover}>
      <Text style={[s.buttonText, { color: k.text }]}>{link.label}</Text>
      {k.arrow ? <Icon name="arrowRight" size={IconSize.inline} color={k.text} /> : null}
    </Tap>
  );
}

/** The page's left and right edges: where the top bar's logo starts and its last button ends. */
export type Gutter = { left: number; right: number };

export function AboutHero({ page, wide, gutter }: { page: AboutPage; wide: boolean; gutter: Gutter }) {
  const lifted = page.stats.length > 0;
  return (
    <View style={[s.hero, lifted && s.heroLifted]}>
      <LinearGradient colors={[Maple.navyDeep, Maple.navyDeep, Maple.blue]} locations={[0, 0.55, 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      {page.photo && wide ? (
        <View style={s.photoWide}>
          <Image decorative source={page.photo} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="center" />
          <LinearGradient colors={[Maple.navyDeep, Overlay.tint0B1A3FA0]} start={{ x: 0, y: 0.5 }} end={{ x: 0.35, y: 0.5 }} style={StyleSheet.absoluteFill} />
        </View>
      ) : null}
      {page.photo && !wide ? (
        <View style={s.photoPhone}>
          <Image decorative source={page.photo} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="center" />
          <LinearGradient colors={[Overlay.tint0B1A3FA0, Maple.navyDeep]} start={{ x: 0.5, y: 0.55 }} end={{ x: 0.5, y: 1 }} style={StyleSheet.absoluteFill} />
        </View>
      ) : null}
      <View style={[wide ? s.copy : s.copyPhone, { paddingLeft: gutter.left, paddingRight: gutter.right }]}>
        <View style={wide ? s.copyWide : null}>
          <Eyebrow text={page.eyebrow} onNavy />
          <Text style={wide ? s.title : s.titlePhone} {...PAGE_TITLE}>
            {page.headline.lead}
            {'\n'}
            {page.headline.pre}
            <Text style={s.accent}>{page.headline.accent}</Text>
          </Text>
          <Text style={wide ? s.sub : s.subPhone}>{page.sub}</Text>
          {page.cta || page.second ? (
            <View style={s.ctas}>
              {page.cta ? <LinkButton link={page.cta} /> : null}
              {page.second ? <LinkButton link={page.second} kind="outline" /> : null}
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
}

/** Maple's figures, each counted by the API; the card is left out when there are none. */
export function AboutStats({ stats, wide }: { stats: readonly AboutStat[]; wide: boolean }) {
  if (stats.length === 0) return null;
  return (
    <View style={[s.stats, wide ? s.statsWide : s.statsPhone]}>
      {stats.map((st, i) => (
        <View key={st.metric} style={[s.stat, wide ? s.statWide : s.statPhone, wide && i > 0 && s.statRule]}>
          <Icon name={st.icon} size={IconSize.feature} color={Maple.navy} />
          <View style={s.statText}>
            <Text style={s.statValue}>{st.value}</Text>
            <Text style={s.statLabel} numberOfLines={2}>
              {st.label}
            </Text>
          </View>
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  hero: { overflow: 'hidden', backgroundColor: Maple.navyDeep },
  heroLifted: { paddingBottom: STATS_OVERLAP },
  photoWide: { position: 'absolute', top: 0, bottom: 0, right: 0, width: '60%' },
  photoPhone: { width: '100%', height: PHONE_PHOTO_HEIGHT },
  copy: { paddingTop: Space.xxxl, paddingBottom: Space.huge },
  copyPhone: { paddingTop: Space.xs, paddingBottom: Space.xl },
  copyWide: { maxWidth: 620, gap: Space.xs },
  eyebrow: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, marginBottom: Space.xs },
  rule: { ...RULE, borderRadius: Radii.pill, backgroundColor: ACCENT },
  eyebrowText: { ...TypeScale.eyebrow },
  title: { ...TypeScale.displayTitle, color: Maple.white },
  titlePhone: { ...TypeScale.displayTitlePhone, color: Maple.white },
  accent: { color: ACCENT },
  sub: { ...TypeScale.lead, color: Maple.white, marginTop: Space.xs },
  subPhone: { ...TypeScale.bodySecondary, color: Maple.onBlueMuted, marginTop: Space.xs },
  ctas: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm, marginTop: Space.lg },
  button: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, minHeight: ControlHeight.large, paddingHorizontal: Space.xl, borderRadius: Radii.controlLarge },
  buttonText: { ...TypeScale.button },
  stats: { flexDirection: 'row', borderRadius: Radii.panel, backgroundColor: Maple.surface, ...CARD_SHADOW },
  statsWide: { width: '100%', marginTop: -STATS_OVERLAP, paddingVertical: Space.lg, paddingHorizontal: Space.md },
  statsPhone: { width: '100%', flexWrap: 'wrap', marginTop: -STATS_OVERLAP, padding: Space.xs },
  stat: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  statWide: { flex: 1, minWidth: 0, justifyContent: 'center', paddingHorizontal: Space.md },
  statPhone: { width: '50%', padding: Space.sm },
  statRule: { borderLeftWidth: 1, borderLeftColor: Maple.border },
  statText: { flexShrink: 1 },
  statValue: { ...TypeScale.sectionTitle, color: Maple.navy },
  statLabel: { ...TypeScale.meta, color: Maple.secondary },
});
