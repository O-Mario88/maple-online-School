/** The past paper page's breadcrumb and hero (Dec 2026 reference): crest, title, line, facts and photo. */
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { Tap } from '@/components/ui';
import { IconSize, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { Overlay } from '@/constants/palette';
import { PAGE_TITLE } from '@/lib/fonts/type';
import type { IconName } from '@/lib/icons';

import { crumbHref } from '../HomeNav';
import { CARD_SHADOW } from '../palette';
import { boardShort, type Paper, type PaperPage, paperCrumbs } from './paper';

/** The photo's share of the hero, as in the reference, and how far its fade reaches into it. */
const PHOTO_SHARE = '31%';
const PHOTO_FADE = [Maple.blueSoft, Overlay.tintEEF2F7A0] as const;
const PHOTO_FADE_STOPS = [0, 0.45] as const;
const CREST_TILE = 88;
const CREST = 72;

/** Home › Past Papers › board › exam › subject › year; every step but the last opens its page. */
export function PaperCrumbs({ paper }: { paper: Paper }) {
  const crumbs = paperCrumbs(paper);
  return (
    <View style={s.crumbs} accessibilityRole="navigation" accessibilityLabel="Breadcrumb">
      <Tap role="link" label="Home" onPress={() => router.push('/')} style={s.crumbHome}>
        <Icon name="home" size={IconSize.inline} color={Maple.body} />
      </Tap>
      {crumbs.map((c, i) => (
        <View key={`${i}-${c}`} style={s.crumb}>
          <Icon name="chevronRight" size={14} color={Maple.secondary} />
          {i === crumbs.length - 1 ? (
            <Text style={s.crumbText}>{c}</Text>
          ) : (
            <Tap role="link" label={c} onPress={() => router.push(crumbHref(c))}>
              <Text style={s.crumbText}>{c}</Text>
            </Tap>
          )}
        </View>
      ))}
    </View>
  );
}

function Crest({ paper, wide }: { paper: Paper; wide: boolean }) {
  if (!paper.crest) return <Text style={wide ? s.flag : s.flagPhone}>{paper.flag}</Text>;
  return (
    <View style={[s.crestTile, !wide && s.crestTilePhone]}>
      <Image source={paper.crest} style={wide ? s.crest : s.crestPhone} contentFit="contain" accessibilityLabel={`${paper.boardName} crest`} />
    </View>
  );
}

/** The paper's title over the page's line and its facts, with the crest (or flag) and, on wide screens, the photo. */
export function PaperHero({ page, wide }: { page: PaperPage; wide: boolean }) {
  const { paper } = page;
  const facts: { icon: IconName; text: string }[] = [
    { icon: 'school', text: wide ? paper.boardName : boardShort(paper) },
    { icon: 'chart', text: paper.exam },
    { icon: 'book', text: paper.subjectName },
    { icon: 'calendar', text: paper.year },
  ];
  return (
    <View style={[s.hero, wide && s.heroWide]}>
      {wide && page.hero ? (
        <View style={s.photo}>
          <Image decorative source={page.hero} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="right" />
          <LinearGradient colors={PHOTO_FADE} locations={PHOTO_FADE_STOPS} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
        </View>
      ) : null}
      <View style={[s.row, !wide && s.rowPhone]}>
        <Crest paper={paper} wide={wide} />
        {wide ? <View style={s.divider} /> : null}
        <View style={[s.copy, wide && s.copyWide]}>
          <Text style={wide ? s.title : s.titlePhone} {...PAGE_TITLE}>
            {paper.title}
          </Text>
          {page.sub ? <Text style={s.sub}>{page.sub}</Text> : null}
          <View style={s.facts}>
            {facts.map((f) => (
              <View key={f.icon} style={s.fact}>
                <Icon name={f.icon} size={IconSize.inline} color={Maple.body} />
                <Text style={s.factText}>{f.text}</Text>
              </View>
            ))}
          </View>
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  crumbs: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', alignSelf: 'flex-start', gap: Space.xs, paddingHorizontal: Space.sm, paddingVertical: Space.xxs, borderRadius: Radii.pill, backgroundColor: Maple.surface },
  crumbHome: { padding: Space.xxs },
  crumb: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  crumbText: { ...TypeScale.meta, color: Maple.body },
  hero: { borderRadius: Radii.panel, overflow: 'hidden', backgroundColor: Maple.blueSoft, padding: Space.lg },
  heroWide: { minHeight: 150, justifyContent: 'center', paddingHorizontal: Space.xxl, paddingVertical: Space.xl },
  photo: { position: 'absolute', top: 0, bottom: 0, right: 0, width: PHOTO_SHARE },
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.xl },
  rowPhone: { flexDirection: 'row-reverse', alignItems: 'flex-start', gap: Space.md },
  crestTile: { width: CREST_TILE, height: CREST_TILE, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.card, backgroundColor: Maple.surface, ...CARD_SHADOW },
  crestTilePhone: { width: 56, height: 56 },
  crest: { width: CREST, height: CREST },
  crestPhone: { width: 46, height: 46 },
  flag: { fontSize: 56 },
  flagPhone: { fontSize: 40 },
  divider: { width: 1, alignSelf: 'stretch', marginVertical: Space.xs, backgroundColor: Maple.blueLine },
  copy: { flex: 1, gap: Space.xs },
  copyWide: { maxWidth: '64%' },
  title: { ...TypeScale.pageTitle, fontSize: 32, lineHeight: 40, color: Maple.navy },
  titlePhone: { ...TypeScale.displayTitlePhone, color: Maple.navy },
  sub: { ...TypeScale.body, color: Maple.body },
  facts: { flexDirection: 'row', flexWrap: 'wrap', columnGap: Space.lg, rowGap: Space.xs, marginTop: Space.xxs },
  fact: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  factText: { ...TypeScale.bodySecondary, color: Maple.body },
});
