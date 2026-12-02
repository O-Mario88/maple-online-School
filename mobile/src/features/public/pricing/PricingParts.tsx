/**
 * The pricing page's other sections: the hero beside its photo, the strip of value points, the
 * "Also on Maple" cards and the questions about paying.
 */
import { LinearGradient } from 'expo-linear-gradient';
import { type Href, router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { Button, Tap } from '@/components/ui';
import { Categorical, IconSize, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { Overlay, Palette } from '@/constants/palette';
import { PAGE_TITLE } from '@/lib/fonts/type';
import type { IconName } from '@/lib/icons';
import { isServed } from '@/lib/served';

import { CARD_SHADOW } from '../palette';
import type { PricingCard, PricingPage, PricingQuestion } from './pricing';

const go = (href: Href) => router.push(href);

/** The hero's photo fades into the card's pale blue on its left. */
const PHOTO_FADE = [Maple.blueSoft, Overlay.tintEEF2F7A0] as const;
const PHOTO_FADE_STOPS = [0, 0.3] as const;
const HERO_HEIGHT = 260;
const PHONE_PHOTO_HEIGHT = 170;
const DISC = 48;
/** Below the desktop layout, points and cards sit two to a row once each can be this wide. */
const PAIR_MIN = 300;

/** Each value point and card takes the next of these icon colours, in the design's order. */
const TINTS: readonly { color: string; soft: string }[] = [
  { color: Maple.blue, soft: Maple.blueSoft },
  { color: Maple.success, soft: Maple.successSoft },
  { color: Categorical.teal, soft: Palette.teal100b },
  { color: Palette.orange600, soft: Palette.orange100 },
];
const tint = (i: number) => TINTS[i % TINTS.length];

function Disc({ icon, index }: { icon: IconName; index: number }) {
  const t = tint(index);
  return (
    <View style={[s.disc, { backgroundColor: t.soft }]}>
      <Icon name={icon} size={IconSize.section} color={t.color} />
    </View>
  );
}

export function Hero({ page, wide }: { page: PricingPage; wide: boolean }) {
  return (
    <View style={[s.hero, wide && s.heroWide]}>
      {page.photo && wide ? (
        <View style={s.photoWide}>
          <Image decorative source={page.photo} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="right" />
          <LinearGradient colors={PHOTO_FADE} locations={PHOTO_FADE_STOPS} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
        </View>
      ) : null}
      {page.photo && !wide ? <Image decorative source={page.photo} style={s.photoPhone} contentFit="cover" contentPosition="right" /> : null}
      <View style={[s.heroCopy, wide && s.heroCopyWide]}>
        <View style={s.eyebrow}>
          <Icon name="wallet" size={IconSize.inline} color={Maple.navy} />
          <Text style={s.eyebrowText}>{page.eyebrow.toUpperCase()}</Text>
        </View>
        <Text style={[s.h1, !wide && s.h1Phone]} {...PAGE_TITLE}>
          {`${page.title} `}
          <Text style={s.h1Accent}>{page.highlight}</Text>
        </Text>
        <Text style={s.sub}>{page.sub}</Text>
        <View style={s.ctas}>
          <Button label="Start Free" size="large" onPress={() => go('/sign-up')} />
          <Button label="Browse Subjects" size="large" variant="secondary" onPress={() => go('/explore')} />
        </View>
      </View>
    </View>
  );
}

export function Points({ page, wide }: { page: PricingPage; wide: boolean }) {
  if (page.points.length === 0) return null;
  return (
    <View style={[s.points, wide && s.pointsWide]}>
      {page.points.map((p, i) => (
        <View key={p.title} style={[s.point, wide ? s.pointWide : s.pointPhone, wide && i > 0 && s.pointRule]}>
          <Disc icon={p.icon} index={i} />
          <View style={s.fill}>
            <Text style={s.cardTitle}>{p.title}</Text>
            <Text style={s.meta}>{p.detail}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

/** A card's link shows only where the build serves the page it opens. */
function AlsoCard({ card, index, wide }: { card: PricingCard; index: number; wide: boolean }) {
  const href = card.href && card.link && isServed(card.href) ? card.href : null;
  return (
    <View style={[s.also, wide ? s.alsoWide : s.alsoPhone]}>
      <Disc icon={card.icon} index={index} />
      <View style={s.fill}>
        <Text style={s.cardTitle}>{card.title}</Text>
        <Text style={s.body}>{card.text}</Text>
      </View>
      {href ? (
        <Tap role="link" label={card.link ?? card.title} onPress={() => go(href)} style={s.link}>
          <Text style={s.linkText}>{card.link}</Text>
          <Icon name="arrowRight" size={IconSize.inline} color={Maple.blue} />
        </Tap>
      ) : null}
    </View>
  );
}

export function Also({ cards, wide }: { cards: readonly PricingCard[]; wide: boolean }) {
  if (cards.length === 0) return null;
  return (
    <View style={s.section}>
      <Text style={s.h2} accessibilityRole="header">
        Also on Maple
      </Text>
      <View style={[s.alsoRow, wide && s.rowWide]}>
        {cards.map((c, i) => (
          <AlsoCard key={c.title} card={c} index={i} wide={wide} />
        ))}
      </View>
    </View>
  );
}

export function Questions({ items }: { items: readonly PricingQuestion[] }) {
  const [open, setOpen] = useState<string | null>(null);
  if (items.length === 0) return null;
  return (
    <View style={s.section}>
      <Text style={s.h2} accessibilityRole="header">
        Questions about paying
      </Text>
      <View style={s.faq}>
        {items.map((q, i) => {
          const on = open === q.question;
          return (
            <View key={q.question} style={i > 0 && s.faqRule}>
              <Tap label={q.question} selected={on} onPress={() => setOpen(on ? null : q.question)} style={s.faqRow}>
                <Text style={[s.cardTitle, s.fill]}>{q.question}</Text>
                <Icon name={on ? 'minus' : 'plus'} size={IconSize.inline} color={Maple.navy} />
              </Tap>
              {on ? <Text style={[s.body, s.answer]}>{q.answer}</Text> : null}
            </View>
          );
        })}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  section: { gap: Space.sm },
  hero: { overflow: 'hidden', borderRadius: Radii.panel, backgroundColor: Maple.blueSoft },
  heroWide: { minHeight: HERO_HEIGHT, justifyContent: 'center' },
  photoWide: { position: 'absolute', top: 0, right: 0, bottom: 0, width: '46%' },
  photoPhone: { width: '100%', height: PHONE_PHOTO_HEIGHT },
  heroCopy: { gap: Space.sm, padding: Space.xl },
  heroCopyWide: { maxWidth: '62%', paddingHorizontal: Space.huge, paddingVertical: Space.xxl },
  eyebrow: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  eyebrowText: { ...TypeScale.label, fontWeight: '600', color: Maple.navy, letterSpacing: 0.6 },
  h1: { ...TypeScale.displayTitle, color: Maple.navy },
  h1Phone: { ...TypeScale.displayTitlePhone },
  h1Accent: { color: Maple.blue },
  sub: { ...TypeScale.body, color: Maple.body },
  ctas: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm, marginTop: Space.xs },
  points: { flexWrap: 'wrap', flexDirection: 'row', borderRadius: Radii.panel, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface, ...CARD_SHADOW },
  pointsWide: { flexWrap: 'nowrap', paddingVertical: Space.md },
  point: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, padding: Space.md },
  pointWide: { flex: 1, paddingHorizontal: Space.xl },
  pointPhone: { flexGrow: 1, flexBasis: PAIR_MIN },
  pointRule: { borderLeftWidth: 1, borderLeftColor: Maple.border },
  disc: { width: DISC, height: DISC, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.pill },
  cardTitle: { ...TypeScale.cardTitle, fontWeight: '700', color: Maple.navy },
  meta: { ...TypeScale.meta, color: Maple.secondary },
  body: { ...TypeScale.bodySecondary, color: Maple.body },
  h2: { ...TypeScale.pageTitle, color: Maple.navy },
  alsoRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.md },
  rowWide: { flexWrap: 'nowrap', alignItems: 'stretch' },
  also: { flexDirection: 'row', alignItems: 'center', gap: Space.md, padding: Space.lg, borderRadius: Radii.panel, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface, ...CARD_SHADOW },
  alsoWide: { flex: 1, flexBasis: 0, minWidth: 0 },
  alsoPhone: { flexGrow: 1, flexBasis: PAIR_MIN },
  link: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs },
  linkText: { ...TypeScale.meta, fontWeight: '600', color: Maple.blue },
  faq: { borderRadius: Radii.panel, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface, paddingHorizontal: Space.xl, ...CARD_SHADOW },
  faqRule: { borderTopWidth: 1, borderTopColor: Maple.border },
  faqRow: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingVertical: Space.md },
  answer: { paddingBottom: Space.md },
});
