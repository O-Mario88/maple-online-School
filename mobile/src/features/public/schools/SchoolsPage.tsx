/**
 * The public For Schools page, /schools (Dec 2026 reference): the hero beside the cost calculator, the
 * feature strip, the curriculum preview and the 15-minute setup. Real builds read the page from the
 * API; sample builds draw mock/schools-page.ts. Drawn at true sizes with Maple's tokens.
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
import { SchoolsHero } from './SchoolsHero';
import { SetupCard } from './SetupCard';

/** The reference's top bar for this page. */
const NAV_LINKS = ['Home', 'Explore', 'Live Classes', 'Past Papers', 'Curriculums', 'For Schools', 'For Teachers'] as const;
const SEARCH_PLACEHOLDER = 'Search subjects, teachers, or past papers';
const TITLE = 'Maple for Schools: Live Classes, Curricula and Progress Tracking';
const DESCRIPTION = 'Give your school live classes, schemes of work built from your curriculum, past papers and progress tracking. See what it costs and set up in 15 minutes.';
/** The page's widest, and the side columns' widths beside the hero and the preview. */
const COLUMN = 1480;
const CALCULATOR = 380;
const SETUP = 420;
/** From this window width the calculator sits beside the hero and the setup card beside the preview. */
const SIDE_COLUMN = 1280;

function Frame({ wide, side, children }: { wide: boolean; side: boolean; children: ReactNode }) {
  return (
    <LightOnly>
      <Head>
        <title>{TITLE}</title>
        <meta name="description" content={DESCRIPTION} />
        <meta property="og:title" content={TITLE} />
        <meta property="og:description" content={DESCRIPTION} />
        <link rel="canonical" href="/schools" />
      </Head>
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
  const calculator = <CostCalculator calculator={page.calculator} plans={page.plans} />;
  const features = <SchoolsFeatures features={page.features} wide={wide} side={side} />;
  const preview = <SchemePreview title={page.preview.title} sub={page.preview.sub} schemes={page.schemes} wide={wide} />;
  const setup = <SetupCard page={page} />;
  return (
    <Frame wide={wide} side={side}>
      <PageScroll style={s.scroll} contentContainerStyle={wide ? s.columnWide : s.column}>
        {side ? (
          <>
            <View style={s.row}>
              <View style={s.flex}>{hero}</View>
              <View style={s.calculator}>{calculator}</View>
            </View>
            {features}
            <View style={s.row}>
              <View style={s.flex}>{preview}</View>
              <View style={s.setup}>{setup}</View>
            </View>
          </>
        ) : wide ? (
          <>
            {hero}
            {features}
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
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.xl },
  flex: { flex: 1, minWidth: 0 },
  calculator: { width: CALCULATOR },
  setup: { width: SETUP },
});
