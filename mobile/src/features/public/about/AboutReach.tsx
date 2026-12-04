/**
 * The About page's middle row as the design draws it: the navy reach panel with its globe on the right
 * (faded into the navy), beside Why Maple's four cards. The panel shows only when Maple wrote one.
 */
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { IconSize, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { Overlay } from '@/constants/palette';

import { Eyebrow, LinkButton } from './AboutHero';
import type { AboutImpact, AboutPage } from './about';

const TILE = 52;
const PANEL_MIN_HEIGHT = 300;
const PHONE_MAP_HEIGHT = 180;
/** Why Maple's cards sit two to a row once each can be this wide. */
const PAIR_MIN = 280;

function Impact({ impact, wide }: { impact: AboutImpact; wide: boolean }) {
  return (
    // A solid navy panel, so the globe's faded edge meets the same navy.
    <View style={[s.panel, wide && s.panelWide]}>
      {impact.map ? (
        <View style={wide ? s.mapWide : s.mapPhone}>
          <Image decorative source={impact.map} style={StyleSheet.absoluteFill} contentFit="cover" />
          <LinearGradient
            colors={[Maple.navyDeep, Overlay.tint0B1A3FA0]}
            start={wide ? { x: 0, y: 0.5 } : { x: 0.5, y: 1 }}
            end={wide ? { x: 0.3, y: 0.5 } : { x: 0.5, y: 0.6 }}
            style={StyleSheet.absoluteFill}
          />
        </View>
      ) : null}
      <View style={[s.panelCopy, wide && s.panelCopyWide]}>
        <Eyebrow text={impact.eyebrow} onNavy />
        <Text style={s.panelTitle} accessibilityRole="header">
          {impact.title}
        </Text>
        <Text style={s.panelBody}>{impact.body}</Text>
        {impact.link ? (
          <View style={s.panelLink}>
            <LinkButton link={impact.link} />
          </View>
        ) : null}
      </View>
    </View>
  );
}

export function AboutReach({ page, wide }: { page: AboutPage; wide: boolean }) {
  const cards = page.why.cards;
  if (!page.impact && cards.length === 0) return null;
  return (
    <View style={[s.row, wide && s.rowWide]}>
      {page.impact ? <Impact impact={page.impact} wide={wide} /> : null}
      {cards.length > 0 ? (
        <View style={[s.why, wide && s.whyWide]}>
          <Eyebrow text={page.why.eyebrow} />
          <View style={s.cards}>
            {cards.map((c) => (
              <View key={c.title} style={s.card}>
                <View style={s.tile}>
                  <Icon name={c.icon} size={IconSize.feature} color={Maple.blue} />
                </View>
                <View style={s.grow}>
                  <Text style={s.cardTitle}>{c.title}</Text>
                  <Text style={s.cardBody}>{c.body}</Text>
                </View>
              </View>
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  row: { gap: Space.xl },
  rowWide: { flexDirection: 'row', alignItems: 'stretch' },
  panel: { overflow: 'hidden', borderRadius: Radii.panel, backgroundColor: Maple.navyDeep },
  panelWide: { flex: 1.15, minWidth: 0, minHeight: PANEL_MIN_HEIGHT, justifyContent: 'center' },
  mapWide: { position: 'absolute', top: 0, bottom: 0, right: 0, width: '62%' },
  mapPhone: { width: '100%', height: PHONE_MAP_HEIGHT },
  panelCopy: { gap: Space.xs, padding: Space.xl },
  panelCopyWide: { maxWidth: '52%', paddingHorizontal: Space.xxxl },
  panelTitle: { ...TypeScale.displayCard, color: Maple.white },
  panelBody: { ...TypeScale.bodySecondary, color: Maple.onBlueMuted },
  panelLink: { flexDirection: 'row', marginTop: Space.sm },
  why: { gap: Space.md },
  whyWide: { flex: 1, minWidth: 0, justifyContent: 'center' },
  cards: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.md },
  card: {
    flexGrow: 1,
    flexBasis: PAIR_MIN,
    flexDirection: 'row',
    gap: Space.md,
    padding: Space.lg,
    borderRadius: Radii.card,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
  },
  tile: { width: TILE, height: TILE, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.card, backgroundColor: Maple.blueSoft },
  grow: { flex: 1, minWidth: 0, gap: Space.xxs },
  cardTitle: { ...TypeScale.cardTitle, color: Maple.navy },
  cardBody: { ...TypeScale.bodySecondary, color: Maple.body },
});
