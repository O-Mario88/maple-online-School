import { LinearGradient } from 'expo-linear-gradient';
import { type Href, Link, router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { Button } from '@/components/ui';
import { Image } from '@/components/picture';
import { PageScroll } from '@/components/shell/PageScroll';
import { Maple, Radii, TypeScale } from '@/constants/maple';
import { Overlay } from '@/constants/palette';
import { LightOnly } from '@/hooks/use-theme';
import { PAGE_TITLE } from '@/lib/fonts/type';
import { isServed } from '@/lib/served';

import { HomeNav } from '../HomeNav';
import { CARD_SHADOW } from '../palette';
import { PhoneBar } from '../PhoneBar';
import { type Board, BOARDS, BOARDS_INTRO, CURRICULUMS_HERO as HERO_COPY, STEPS, STEPS_TITLE } from './content';
import { HowItWorksSheet } from './HowItWorksSheet';

const HERO = require('@/assets/images/curriculums-hero.jpg') as number;
const BOOKS = require('@/assets/images/curriculums-books.jpg') as number;

/** From this width the page takes its desktop layout: the photo hero beside the copy, four cards in a row. */
const DESKTOP_MIN = 900;
/** The design's content column. */
const COLUMN = 1370;
/** Maple Blue deepening to the left so the white headline reads over the sky. */
const HERO_FADE = [Maple.blueHover, Maple.blueHover, Overlay.tint2D4A6EA55, Overlay.tint2D4A6EA0] as const;
const HERO_FADE_STOPS = [0, 0.34, 0.6, 0.86] as const;
/** On a phone the photo is a band above the copy, fading down into Maple Blue. */
const PHONE_FADE = [Overlay.tint2D4A6EA0, Maple.blueHover] as const;
const PHONE_FADE_STOPS = [0.5, 1] as const;
/** From the band's colour to clear: softens the books photo's edges. */
const BAND_FADE = [Maple.blueSoft, Overlay.tintEEF2F7A0] as const;
/** Where the fades end. On the web start/end only set the direction, so the stops set the width. */
const TOP_FADE_STOPS = [0, 0.2] as const;
const SIDE_FADE_STOPS = [0, 0.16] as const;

const go = (href: string) => router.push(href as Href);

/** The public Curriculums page: the boards Maple teaches and how its lessons stay on each syllabus. */
export function CurriculumsPage() {
  const { width } = useWindowDimensions();
  const wide = width >= DESKTOP_MIN;
  const [watching, setWatching] = useState(false);
  return (
    <LightOnly>
      <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
        {wide ? <HomeNav wide active="Curriculums" /> : <PhoneBar />}
        <PageScroll style={styles.scroll} contentContainerStyle={styles.content}>
          <Hero wide={wide} onWatch={() => setWatching(true)} />
          <View style={[styles.column, !wide && styles.columnPhone]}>
            <Boards wide={wide} />
            <Aligned wide={wide} />
          </View>
        </PageScroll>
        <HowItWorksSheet visible={watching} onClose={() => setWatching(false)} />
      </SafeAreaView>
    </LightOnly>
  );
}

function Hero({ wide, onWatch }: { wide: boolean; onWatch: () => void }) {
  return (
    <View style={[styles.hero, wide ? styles.heroWide : styles.heroPhone]}>
      {wide ? (
        <>
          <Image decorative source={HERO} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="right" />
          <LinearGradient colors={HERO_FADE} locations={HERO_FADE_STOPS} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
        </>
      ) : (
        <View style={styles.phonePhoto}>
          <Image decorative source={HERO} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="right" />
          <LinearGradient colors={PHONE_FADE} locations={PHONE_FADE_STOPS} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={StyleSheet.absoluteFill} />
        </View>
      )}
      <View style={[styles.heroInner, !wide && styles.heroInnerPhone]}>
        <View style={styles.heroCopy}>
          <View style={styles.eyebrow}>
            <Icon name="book" size={20} color={Maple.surface} />
            <Text style={styles.eyebrowText}>{HERO_COPY.eyebrow}</Text>
            {wide ? <View style={styles.eyebrowRule} /> : null}
          </View>
          <Text style={[styles.h1, !wide && styles.h1Phone]} {...PAGE_TITLE}>
            {`${HERO_COPY.title} `}
            <Text style={styles.accent}>{HERO_COPY.accent}</Text>
          </Text>
          <Text style={styles.lead}>{HERO_COPY.sub}</Text>
          <View style={styles.ctas}>
            {isServed(HERO_COPY.find.href) ? <Button variant="accent" size="large" icon="book" label={HERO_COPY.find.label} onPress={() => go(HERO_COPY.find.href)} /> : null}
            <Button variant="inverse" size="large" icon="play" label={HERO_COPY.watch} onPress={onWatch} />
          </View>
        </View>
        {wide ? (
          <View style={styles.promise}>
            <View style={styles.promiseBar} />
            <View style={styles.promiseBody}>
              <Icon name="cap" size={28} color={Maple.goldSoft} />
              <Text style={styles.promiseText}>{HERO_COPY.promise}</Text>
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** The design's gold slash before a section title. */
function Slash() {
  return <View style={styles.slash} />;
}

function Boards({ wide }: { wide: boolean }) {
  return (
    <View style={styles.section}>
      <View style={[styles.sectionHead, wide && styles.sectionHeadWide]}>
        <View style={styles.titleRow}>
          <Slash />
          <Text style={[styles.h2, !wide && styles.h2Phone]} accessibilityRole="header">
            {BOARDS_INTRO.title}
          </Text>
        </View>
        <Text style={[styles.sectionSub, wide && styles.sectionSubWide]}>{BOARDS_INTRO.sub}</Text>
      </View>
      <View style={styles.cards}>
        {BOARDS.map((b) => (
          <BoardCard key={b.title} board={b} wide={wide} />
        ))}
      </View>
    </View>
  );
}

function BoardCard({ board: b, wide }: { board: Board; wide: boolean }) {
  return (
    <View style={[styles.card, wide ? styles.cardWide : styles.cardPhone]}>
      <View style={styles.tile}>
        <Icon name={b.icon} size={28} color={Maple.blue} />
      </View>
      <Text style={styles.cardTitle} accessibilityRole="header">
        {b.title}
      </Text>
      <Text style={styles.cardBody}>{b.body}</Text>
      {/* A real link (an <a> on the web), so it can be opened in a new tab and followed by search engines. */}
      {isServed(b.href as Href) ? (
        <Link href={b.href as Href} style={styles.cardLink} accessibilityLabel={`${b.link}: ${b.title}`}>
          {`${b.link} →`}
        </Link>
      ) : null}
    </View>
  );
}

function Aligned({ wide }: { wide: boolean }) {
  return (
    <View style={[styles.band, wide && styles.bandWide]}>
      <View style={[styles.bandLead, wide && styles.bandLeadWide]}>
        <View style={styles.titleRow}>
          <Slash />
          <Text style={[styles.h2, styles.bandTitle, !wide && styles.h2Phone]} accessibilityRole="header">
            {STEPS_TITLE}
          </Text>
        </View>
        {wide ? (
          <View style={styles.books}>
            <Image decorative source={BOOKS} style={StyleSheet.absoluteFill} contentFit="cover" />
            {/* The photo's edges fade into the band, so the books sit on it rather than in a box. */}
            <LinearGradient colors={BAND_FADE} locations={TOP_FADE_STOPS} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={StyleSheet.absoluteFill} />
            <LinearGradient colors={BAND_FADE} locations={SIDE_FADE_STOPS} start={{ x: 1, y: 0 }} end={{ x: 0, y: 0 }} style={StyleSheet.absoluteFill} />
          </View>
        ) : null}
      </View>
      {wide ? <View style={styles.bandRule} /> : null}
      <View style={[styles.steps, wide && styles.stepsWide]}>
        {STEPS.map((s) => (
          <View key={s.title} style={[styles.step, wide && styles.stepWide]}>
            <View style={[styles.tile, styles.tileOnBand]}>
              <Icon name={s.icon} size={28} color={Maple.blue} />
            </View>
            <Text style={styles.stepTitle}>{s.title}</Text>
            <Text style={styles.cardBody}>{s.body}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Maple.surface },
  scroll: { backgroundColor: Maple.canvas },
  content: { paddingBottom: 48 },
  hero: { overflow: 'hidden', backgroundColor: Maple.blueHover },
  heroWide: { minHeight: 356 },
  heroPhone: { minHeight: 0 },
  heroInner: { width: '100%', maxWidth: COLUMN, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 48, paddingHorizontal: 64, paddingVertical: 44 },
  heroInnerPhone: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 32 },
  phonePhoto: { height: 200 },
  heroCopy: { flexShrink: 1, maxWidth: 640, gap: 16 },
  eyebrow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  eyebrowText: { ...TypeScale.eyebrow, color: Maple.surface, textTransform: 'uppercase' },
  eyebrowRule: { width: 120, height: 1, backgroundColor: Overlay.whiteA40 },
  h1: { ...TypeScale.heroTitle, color: Maple.surface },
  h1Phone: TypeScale.heroTitlePhone,
  accent: { fontStyle: 'italic', color: Maple.goldSoft },
  lead: { ...TypeScale.lead, color: Overlay.whiteA92 },
  ctas: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, marginTop: 8 },
  promise: { flexDirection: 'row', gap: 18, width: 300, padding: 22, borderRadius: Radii.panel, borderWidth: 1, borderColor: Overlay.whiteA45, backgroundColor: Overlay.whiteA12 },
  promiseBar: { width: 3, borderRadius: Radii.pill, backgroundColor: Maple.goldSoft },
  promiseBody: { flex: 1, gap: 12 },
  promiseText: { ...TypeScale.body, color: Maple.surface },
  column: { width: '100%', maxWidth: COLUMN, alignSelf: 'center', gap: 32, paddingHorizontal: 24, paddingTop: 40 },
  columnPhone: { gap: 28, paddingHorizontal: 16, paddingTop: 28 },
  section: { gap: 24 },
  sectionHead: { gap: 12 },
  sectionHeadWide: { flexDirection: 'row', alignItems: 'center', gap: 56 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  slash: { width: 4, height: 38, borderRadius: Radii.pill, backgroundColor: Maple.gold, transform: [{ rotate: '22deg' }] },
  h2: { ...TypeScale.displayTitle, color: Maple.navy },
  h2Phone: TypeScale.displayTitlePhone,
  sectionSub: { ...TypeScale.body, color: Maple.body },
  sectionSubWide: { flex: 1 },
  cards: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  card: { gap: 10, padding: 28, borderRadius: Radii.panel, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface, ...CARD_SHADOW },
  cardWide: { flexBasis: 0, flexGrow: 1, minWidth: 240 },
  cardPhone: { width: '100%', padding: 22 },
  tile: { width: 56, height: 56, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.card, backgroundColor: Maple.blueSoft },
  tileOnBand: { borderWidth: 1, borderColor: Maple.blueLine, backgroundColor: Maple.surface },
  cardTitle: { ...TypeScale.displayCard, marginTop: 6, color: Maple.navy },
  cardBody: { ...TypeScale.body, color: Maple.body },
  cardLink: { ...TypeScale.button, marginTop: 'auto', paddingTop: 8, color: Maple.blue },
  band: { gap: 24, padding: 24, borderRadius: Radii.panel * 1.5, backgroundColor: Maple.blueSoft, overflow: 'hidden' },
  bandWide: { flexDirection: 'row', alignItems: 'stretch', gap: 48, paddingVertical: 28, paddingHorizontal: 40, paddingBottom: 0 },
  bandLead: { gap: 16 },
  bandLeadWide: { width: 360, justifyContent: 'space-between' },
  bandTitle: { flexShrink: 1 },
  books: { width: 340, height: 180, marginTop: 8, marginLeft: -40 },
  bandRule: { width: 1, marginVertical: 12, marginBottom: 40, backgroundColor: Maple.blueLine },
  steps: { gap: 24 },
  stepsWide: { flex: 1, flexDirection: 'row', gap: 32, paddingBottom: 32 },
  step: { gap: 10 },
  stepWide: { flex: 1 },
  stepTitle: { ...TypeScale.displayCard, color: Maple.navy },
});
