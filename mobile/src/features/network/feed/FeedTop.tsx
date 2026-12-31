/**
 * The top of a School Network feed (references 1–4): the photo hero (with action tiles along its foot,
 * a list down its side, or the school pipeline), the row of cards under it, the composer and the tabs.
 */
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { type LayoutChangeEvent, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { Button, IconButton, Tap, usePageTitle } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { PAGE_TITLE } from '@/lib/fonts/type';
import type { IconName } from '@/lib/icons';
import type { FeedHome, Hero, TabKey } from '@/lib/network/feed';

import { TONES } from './PostCard';

const HERO_H = 250;
const HERO_TILES_H = 330;
const HERO_H_PHONE = 200;

function Title({ hero, phone }: { hero: Hero; phone: boolean }) {
  const titleType = usePageTitle();
  return (
    <Text style={phone ? s.titleP : [hero.tiles ? s.titleLine : s.title, titleType]} {...PAGE_TITLE}>
      {`${hero.lead}${hero.break ? '\n' : ' '}`}
      <Text style={s.gold}>{hero.accent}</Text>
    </Text>
  );
}

function Side({ hero }: { hero: Hero }) {
  const side = hero.side;
  if (!side) return null;
  if (side.kind === 'pipeline')
    return (
      <View style={s.pipeline}>
        {side.items.map((it, i) => (
          <View key={it.label} style={s.pipeItem}>
            {i > 0 ? <Icon name="arrowDown" size={18} color={Maple.goldSoft} /> : null}
            <View style={s.pipeChip}>
              <Icon name={it.icon} size={16} color={Maple.navy} />
              <Text style={s.pipeText}>{it.label}</Text>
            </View>
          </View>
        ))}
      </View>
    );
  return (
    <View style={s.list}>
      {side.items.map((it, i) => (
        <View key={it.label} style={[s.listRow, i > 0 && s.listLine]}>
          <Icon name={it.icon} size={18} color={Maple.white} />
          <Text style={s.listText}>{it.label}</Text>
        </View>
      ))}
    </View>
  );
}

/** Below this a banner's tiles wrap under its words, and the writing box leaves its tools to the box it opens. */
const ROOMY = 620;

/** The width a part is drawn at: a feed between two columns can be as narrow as a phone's. */
function useNarrow() {
  const [width, setWidth] = useState(0);
  return [width > 0 && width < ROOMY, (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)] as const;
}

export function FeedHero({ hero, phone = false, onTile }: { hero: Hero; phone?: boolean; onTile: (label: string) => void }) {
  const tiles = hero.tiles && !phone;
  const [narrow, onLayout] = useNarrow();
  const wraps = tiles && narrow;
  return (
    <View onLayout={onLayout} style={[s.hero, wraps ? null : { height: phone ? HERO_H_PHONE : tiles ? HERO_TILES_H : HERO_H }]}>
      <Image source={hero.image} style={[s.photo, phone && s.photoP]} contentFit="cover" accessibilityLabel={hero.sub} />
      <LinearGradient colors={[Maple.navy, Maple.navy, 'transparent']} locations={[0, 0.36, 0.66]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
      <View style={[s.heroRow, tiles ? s.heroRowTiles : s.heroRowFill]}>
        <View style={[s.heroText, tiles && s.heroTextWide, phone && s.heroTextP]}>
          <Title hero={hero} phone={phone} />
          <Text style={[s.sub, phone && s.subP]}>{hero.sub}</Text>
        </View>
        {phone ? null : <Side hero={hero} />}
      </View>
      {tiles ? (
        <View style={[s.tiles, wraps && s.tilesWrap]}>
          {hero.tiles?.map((t) => (
            <Tap key={t.label} onPress={() => onTile(t.label)} label={t.label} style={[s.tile, wraps && s.tileWrap]} hoverStyle={s.tileHover}>
              <Icon name={t.icon} size={26} color={Maple.blue} />
              <Text style={s.tileText}>{t.label}</Text>
              {t.sub ? <Text style={s.tileSub}>{t.sub}</Text> : null}
            </Tap>
          ))}
        </View>
      ) : null}
    </View>
  );
}

export function FeedCards({ cards, phone = false, onCard }: { cards: NonNullable<FeedHome['cards']>; phone?: boolean; onCard: (title: string) => void }) {
  const items = cards.map((c) => (
    <Tap key={c.title} onPress={() => onCard(c.title)} style={[s.card, phone ? s.cardP : s.cardGrow, { backgroundColor: TONES[c.tone].bg }]} hoverStyle={s.tileHover}>
      <Icon name={c.icon} size={28} color={TONES[c.tone].fg} />
      <Text style={[s.cardTitle, { color: Maple.navy }]}>{c.title}</Text>
      {c.sub ? <Text style={s.cardSub}>{c.sub}</Text> : null}
    </Tap>
  ));
  if (phone)
    return (
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.cardsP}>
        {items}
      </ScrollView>
    );
  return <View style={s.cards}>{items}</View>;
}

export function Composer({ c, onOpen, phone = false }: { c: NonNullable<FeedHome['composer']>; onOpen: () => void; phone?: boolean }) {
  const [narrow, onLayout] = useNarrow();
  return (
    <View style={s.composer} onLayout={onLayout}>
      <Image decorative source={c.avatar} style={s.me} contentFit="cover" />
      <Tap onPress={onOpen} label={c.placeholder} style={s.field} hoverStyle={s.fieldHover}>
        <Text style={s.placeholder} numberOfLines={1}>
          {c.placeholder}
        </Text>
      </Tap>
      {phone || narrow ? null : c.tools.map((t: IconName) => <IconButton key={t} icon={t} label={`Add ${t}`} onPress={onOpen} />)}
      <Button label="Post" onPress={onOpen} />
    </View>
  );
}

/** Ref 5's "My Classes" row. */
export function FeedStrip({ strip, onOpen }: { strip: NonNullable<FeedHome['strip']>; onOpen: (title: string) => void }) {
  return (
    <View style={s.strip}>
      <View style={s.stripHead}>
        <Text style={s.stripTitle} accessibilityRole="header">
          {strip.title}
        </Text>
        <Tap onPress={() => onOpen(strip.link)} role="link" label={`${strip.link}: ${strip.title}`} style={s.stripLink} hoverStyle={s.tabHover}>
          <Text style={s.stripLinkText}>{strip.link}</Text>
        </Tap>
      </View>
      <View style={s.stripRow}>
        {strip.items.map((it) => (
          <Tap key={it.title} onPress={() => onOpen(it.title)} style={s.stripItem} hoverStyle={s.tabHover}>
            <View style={s.stripIcon}>
              <Icon name={it.icon} size={20} color={Maple.blueText} />
            </View>
            <View>
              <Text style={s.stripItemTitle}>{it.title}</Text>
              <Text style={s.cardSub}>{it.sub}</Text>
            </View>
          </Tap>
        ))}
      </View>
    </View>
  );
}

export function FeedTabs({ home, tab, onTab, onFilter }: { home: FeedHome; tab: TabKey; onTab: (t: TabKey) => void; onFilter: () => void }) {
  return (
    <View style={s.tabsRow}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.tabs} accessibilityRole="tablist">
        {home.tabs.map((t) => {
          const on = t.key === tab;
          return (
            <Tap key={t.key} onPress={() => onTab(t.key)} role="tab" selected={on} label={t.label} style={[s.tab, on && s.tabOn]} hoverStyle={s.tabHover}>
              {t.icon ? <Icon name={t.icon} size={18} color={on ? Maple.blueText : Maple.body} /> : null}
              <Text style={[s.tabText, on && s.tabTextOn]}>{t.label}</Text>
            </Tap>
          );
        })}
      </ScrollView>
      {home.filter ? (
        <Tap onPress={onFilter} label={`Show: ${home.filter}`} style={s.filter} hoverStyle={s.tabHover}>
          <Text style={s.filterText}>{home.filter}</Text>
          <Icon name="chevronDown" size={14} color={Maple.navy} />
        </Tap>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  hero: { borderRadius: Radii.panel, overflow: 'hidden', backgroundColor: Maple.navy },
  photo: { position: 'absolute', right: 0, top: 0, bottom: 0, width: '64%' },
  photoP: { width: '72%' },
  heroRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: Space.xxl, gap: Space.lg },
  heroRowFill: { flex: 1 },
  heroRowTiles: { paddingTop: Space.xl },
  heroText: { flex: 1, maxWidth: 600 },
  heroTextWide: { maxWidth: 760 },
  heroTextP: { maxWidth: 240 },
  title: { ...TypeScale.displayTitle, color: Maple.white },
  titleLine: { ...TypeScale.heroTitlePhone, color: Maple.white },
  // On a phone the headline shares the banner with a photograph, so it keeps the size that fits beside it.
  titleP: { ...TypeScale.displayCard, color: Maple.white },
  gold: { color: Maple.goldSoft, fontStyle: 'italic' },
  sub: { ...TypeScale.lead, color: Maple.onBlueMuted, marginTop: Space.sm, maxWidth: 520 },
  subP: { ...TypeScale.meta, color: Maple.onBlueMuted },
  list: { width: 220, paddingVertical: Space.xs, paddingHorizontal: Space.md, borderRadius: Radii.card, backgroundColor: Maple.navy, borderWidth: 1, borderColor: Maple.onBlueLine },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 40 },
  listLine: { borderTopWidth: 1, borderTopColor: Maple.onBlueLine },
  listText: { ...TypeScale.label, color: Maple.white, fontWeight: '600' },
  pipeline: { width: 220, alignItems: 'stretch', gap: 2 },
  pipeItem: { alignItems: 'center', gap: 2 },
  pipeChip: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Space.xs, minHeight: 38, borderRadius: Radii.control, backgroundColor: Maple.surface },
  pipeText: { ...TypeScale.label, color: Maple.navy, fontWeight: '600' },
  tiles: { position: 'absolute', left: Space.md, right: Space.md, bottom: Space.md, flexDirection: 'row', gap: Space.sm },
  tilesWrap: { position: 'relative', left: 0, right: 0, bottom: 0, flexWrap: 'wrap', padding: Space.md },
  tileWrap: { flexGrow: 1, flexShrink: 1, flexBasis: '30%' },
  tile: { flex: 1, minHeight: 96, borderRadius: Radii.card, backgroundColor: Maple.surface, alignItems: 'center', justifyContent: 'center', gap: Space.xxs, padding: Space.sm },
  tileHover: { opacity: 0.88 },
  tileText: { ...TypeScale.label, color: Maple.navy, fontWeight: '700', textAlign: 'center' },
  tileSub: { ...TypeScale.meta, color: Maple.secondary, textAlign: 'center' },
  cards: { flexDirection: 'row', gap: Space.sm },
  cardsP: { gap: Space.sm, paddingRight: Space.md },
  card: { minHeight: 96, borderRadius: Radii.card, padding: Space.md, gap: Space.xxs, justifyContent: 'center' },
  cardGrow: { flex: 1 },
  cardP: { width: 150 },
  cardTitle: { ...TypeScale.label, fontWeight: '700' },
  cardSub: { ...TypeScale.meta, color: Maple.body },
  composer: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, backgroundColor: Maple.surface, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.border, padding: Space.sm },
  me: { width: 44, height: 44, borderRadius: Radii.pill },
  field: { flex: 1, minHeight: 44, justifyContent: 'center', paddingHorizontal: Space.md, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.subtle },
  fieldHover: { borderColor: Maple.blueLine },
  placeholder: { ...TypeScale.body, color: Maple.muted },
  strip: { backgroundColor: Maple.surface, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.border, padding: Space.md, gap: Space.sm },
  stripHead: { flexDirection: 'row', alignItems: 'center' },
  stripTitle: { ...TypeScale.sectionTitle, color: Maple.navy, flex: 1 },
  stripLink: { minHeight: 28, justifyContent: 'center', paddingHorizontal: Space.xxs, borderRadius: Radii.control },
  stripLinkText: { ...TypeScale.label, color: Maple.blueText, fontWeight: '600' },
  stripRow: { flexDirection: 'row', gap: Space.sm, flexWrap: 'wrap' },
  stripItem: { flexGrow: 1, flexBasis: 180, flexDirection: 'row', alignItems: 'center', gap: Space.sm, padding: Space.sm, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border },
  stripIcon: { width: 40, height: 40, borderRadius: Radii.control, backgroundColor: Maple.blueSoft, alignItems: 'center', justifyContent: 'center' },
  stripItemTitle: { ...TypeScale.label, color: Maple.navy, fontWeight: '700' },
  tabsRow: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: Maple.border, gap: Space.sm },
  tabs: { gap: Space.xxs },
  tab: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, minHeight: 44, paddingHorizontal: Space.sm, borderBottomWidth: 3, borderBottomColor: 'transparent' },
  tabOn: { borderBottomColor: Maple.blue },
  tabHover: { backgroundColor: Maple.blueSoft },
  tabText: { ...TypeScale.label, color: Maple.body },
  tabTextOn: { color: Maple.blueText, fontWeight: '700' },
  filter: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs, minHeight: 36, paddingHorizontal: Space.sm, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, marginLeft: 'auto' },
  filterText: { ...TypeScale.label, color: Maple.navy },
});
