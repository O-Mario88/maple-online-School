/**
 * The foot of the About page as the design draws it: the strip of the partners Maple stored (left out
 * when there are none) and the navy join banner.
 */
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, Text, View } from 'react-native';

import { Image } from '@/components/picture';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';

import { CARD_SHADOW } from '../palette';
import { LinkButton } from './AboutHero';
import type { AboutPage, AboutPartner } from './about';

const LOGO = 48;
/** A logo that spells its name is drawn wider, at the strip's logo height. */
const WORDMARK = { width: 150, height: 42 } as const;
const PARTNER_MIN = 200;

function Partner({ partner }: { partner: AboutPartner }) {
  if (partner.wordmark && partner.logo) {
    return (
      <View style={s.partner}>
        <Image source={partner.logo} accessibilityLabel={[partner.name, partner.detail].filter(Boolean).join(', ')} style={WORDMARK} contentFit="contain" contentPosition="left" />
      </View>
    );
  }
  return (
    <View style={s.partner}>
      {partner.logo ? <Image decorative source={partner.logo} style={s.logo} contentFit="contain" /> : null}
      <View style={s.partnerText}>
        <Text style={s.partnerName}>{partner.name}</Text>
        {partner.detail ? <Text style={s.partnerDetail}>{partner.detail}</Text> : null}
      </View>
    </View>
  );
}

export function AboutPartners({ page, wide }: { page: AboutPage; wide: boolean }) {
  const { items, link } = page.partners;
  if (items.length === 0) return null;
  return (
    <View style={[s.strip, wide && s.stripWide]}>
      <Text style={[s.stripTitle, wide && s.stripTitleWide]} accessibilityRole="header">
        {page.partners.title}
      </Text>
      <View style={s.partners}>
        {items.map((p) => (
          <Partner key={p.name} partner={p} />
        ))}
      </View>
      {link ? <LinkButton link={link} /> : null}
    </View>
  );
}

export function AboutJoin({ page, wide }: { page: AboutPage; wide: boolean }) {
  const { join } = page;
  return (
    <View style={[s.join, wide && s.joinWide]}>
      <LinearGradient colors={[Maple.navyDeep, Maple.blue]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <Text style={[s.joinTitle, wide && s.joinTitleWide]} accessibilityRole="header">
        {join.title}
      </Text>
      <Text style={[s.joinBody, wide && s.joinBodyWide]}>{join.body}</Text>
      {join.cta ? <LinkButton link={join.cta} /> : null}
    </View>
  );
}

const s = StyleSheet.create({
  strip: { gap: Space.md, padding: Space.xl, borderRadius: Radii.panel, backgroundColor: Maple.surface, ...CARD_SHADOW },
  stripWide: { flexDirection: 'row', alignItems: 'center', gap: Space.xl, paddingHorizontal: Space.xxxl },
  stripTitle: { ...TypeScale.sectionTitle, color: Maple.navy },
  stripTitleWide: { maxWidth: 280, paddingRight: Space.xl, borderRightWidth: 1, borderRightColor: Maple.border },
  partners: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.lg },
  partner: { flexGrow: 1, flexBasis: PARTNER_MIN, flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  logo: { width: LOGO, height: LOGO },
  partnerText: { flexShrink: 1 },
  partnerName: { ...TypeScale.cardTitle, color: Maple.navy },
  partnerDetail: { ...TypeScale.meta, color: Maple.secondary },
  join: { overflow: 'hidden', gap: Space.md, padding: Space.xl, borderRadius: Radii.panel, backgroundColor: Maple.navyDeep, alignItems: 'flex-start' },
  joinWide: { flexDirection: 'row', alignItems: 'center', gap: Space.xxxl, paddingHorizontal: Space.huge + Space.xl, paddingVertical: Space.xl },
  joinTitle: { ...TypeScale.displayCard, color: Maple.white },
  joinTitleWide: { ...TypeScale.pageTitle, maxWidth: 360, paddingRight: Space.xxxl, borderRightWidth: 1, borderRightColor: Maple.onBlueLine },
  joinBody: { ...TypeScale.bodySecondary, color: Maple.onBlueMuted },
  joinBodyWide: { ...TypeScale.body, flex: 1, color: Maple.white },
});
