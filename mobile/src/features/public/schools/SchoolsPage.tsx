/**
 * The public For Schools page, /schools (Dec 2026 reference): the hero beside the cost calculator, the
 * feature strip, the trusted strip, the curriculum preview and the 15-minute setup. Real builds read the
 * page from the API; sample builds draw mock/schools-page.ts. Drawn at the reference's sizes (measured
 * at 1920 wide) with Maple's tokens.
 */
import Head from 'expo-router/head';
import { type ReactNode, useMemo } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PageScroll } from '@/components/shell/PageScroll';
import { Button, EmptyState, Loading } from '@/components/ui';
import { Maple, Space } from '@/constants/maple';
import { LightOnly } from '@/hooks/use-theme';
import { mockData } from '@/lib/mock';

import { HomeNav } from '../HomeNav';
import { PUBLIC_WIDE } from '../palette';
import { PhoneBar } from '../PhoneBar';
import { CostCalculator } from './CostCalculator';
import { SchemePreview } from './SchemePreview';
import type { SchoolsPage as Page } from './schools';
import { useSchools } from './schools-api';
import { SchoolsFeatures } from './SchoolsFeatures';
import { HERO_HEIGHT, SchoolsHero } from './SchoolsHero';
import { SetupCard } from './SetupCard';
import { TrustedStrip } from './TrustedStrip';

/** The reference's top bar for this page: the site's chrome, the same on every public page. */
const NAV_LINKS = ['Home', 'Explore', 'Live Classes', 'Past Papers', 'Curriculums', 'For Schools', 'For Teachers'] as const;
const SEARCH_PLACEHOLDER = 'Search subjects, teachers, or past papers';
/** The page's widest (1738 inside its margins, as the reference at 1920), and the side columns' widths. */
const COLUMN = 1834;
const CALCULATOR = 391;
const SETUP = 520;
/** How far below the hero's top the calculator starts, and the calculator's height beside the hero. */
const CALCULATOR_TOP = 17;
const CALCULATOR_HEIGHT = 430;
/** From this window width the calculator sits beside the hero and the setup card beside the preview. */
const SIDE_COLUMN = 1280;

function Frame({ wide, side, meta, children }: { wide: boolean; side: boolean; meta?: Page['meta']; children: ReactNode }) {
  return (
    <LightOnly>
      {meta ? (
        <Head>
          <title>{meta.title}</title>
          <meta name="description" content={meta.description} />
          <meta property="og:title" content={meta.title} />
          <meta property="og:description" content={meta.description} />
          <link rel="canonical" href="/schools" />
        </Head>
      ) : null}
      <SafeAreaView style={s.safe} edges={['top', 'left', 'right']}>
        {wide ? <HomeNav wide tall={side} links={NAV_LINKS} active="For Schools" searchPlaceholder={side ? SEARCH_PLACEHOLDER : undefined} /> : <PhoneBar />}
        {children}
      </SafeAreaView>
    </LightOnly>
  );
}

/** The page as the reference lays it out at this width. */
function SchoolsView({ page }: { page: Page }) {
  const { width } = useWindowDimensions();
  const wide = width >= PUBLIC_WIDE;
  const side = width >= SIDE_COLUMN;
  const hero = <SchoolsHero page={page} wide={wide} />;
  const calculator = <CostCalculator calculator={page.calculator} plans={page.plans} fill={side} />;
  const features = <SchoolsFeatures features={page.features} wide={wide} side={side} />;
  const trusted = page.trusted ? <TrustedStrip trusted={page.trusted} side={side} /> : null;
  const preview = <SchemePreview words={page.preview} schemes={page.schemes} wide={wide} />;
  const setup = <SetupCard page={page} />;
  return (
    <Frame wide={wide} side={side} meta={page.meta}>
      <PageScroll style={s.scroll} contentContainerStyle={side ? s.columnSide : wide ? s.columnWide : s.column}>
        {side ? (
          <>
            <View style={s.heroRow}>
              <View style={s.flex}>{hero}</View>
              <View style={s.calculator}>{calculator}</View>
            </View>
            <View style={s.features}>{features}</View>
            {trusted}
            <View style={s.row}>
              <View style={s.flex}>{preview}</View>
              <View style={s.setup}>{setup}</View>
            </View>
          </>
        ) : wide ? (
          <>
            {hero}
            {features}
            {trusted}
            <View style={s.row}>
              <View style={s.flex}>{calculator}</View>
              <View style={s.flex}>{setup}</View>
            </View>
            {preview}
          </>
        ) : (
          <>
            {hero}
            {calculator}
            {features}
            {trusted}
            {preview}
            {setup}
          </>
        )}
      </PageScroll>
    </Frame>
  );
}

/** A real build: the page from the API. */
function LiveSchools() {
  const state = useSchools();
  const { width } = useWindowDimensions();
  const wide = width >= PUBLIC_WIDE;
  if (state.status === 'ready') return <SchoolsView page={state.page} />;
  return (
    <Frame wide={wide} side={width >= SIDE_COLUMN}>
      {state.status === 'loading' ? <Loading label="Loading the page for schools" /> : null}
      {state.status === 'failed' ? <EmptyState icon="alert" title="This page didn’t load" body="Check your connection and try again." action={<Button label="Try again" variant="secondary" onPress={state.retry} />} /> : null}
    </Frame>
  );
}

/** Inventory 5: the For Schools page. */
export function SchoolsPage() {
  const sample = useMemo(() => mockData()?.publicPages.schoolsPage, []);
  return sample ? <SchoolsView page={sample} /> : <LiveSchools />;
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Maple.surface },
  scroll: { flex: 1, backgroundColor: Maple.canvas },
  column: { gap: Space.xl, padding: Space.md, paddingBottom: Space.huge },
  columnWide: { width: '100%', maxWidth: COLUMN, alignSelf: 'center', gap: Space.xl, paddingHorizontal: Space.xxl, paddingTop: Space.xl, paddingBottom: Space.huge },
  columnSide: { width: '100%', maxWidth: COLUMN, alignSelf: 'center', gap: Space.md, paddingHorizontal: Space.huge, paddingBottom: Space.xxl },
  heroRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.sm, minHeight: HERO_HEIGHT },
  features: { marginTop: -(Space.sm + Space.xxs) },
  row: { flexDirection: 'row', alignItems: 'stretch', gap: Space.lg },
  flex: { flex: 1, minWidth: 0 },
  calculator: { width: CALCULATOR, height: CALCULATOR_HEIGHT, marginTop: CALCULATOR_TOP },
  setup: { width: SETUP },
});
