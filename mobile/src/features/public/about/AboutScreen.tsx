/**
 * The public About page (Dec 2026 reference): the hero and Maple's figures, the mission, vision and
 * values, the reach panel and why Maple, the partners strip and the join banner. Sample builds draw
 * mock/about.ts; real builds draw the page Maple stored (GET /api/v1/site/about/, figures counted
 * there), or the built-in About until Maple stores one.
 */
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PageScroll } from '@/components/shell/PageScroll';
import { Loading } from '@/components/ui';
import { Maple, Space } from '@/constants/maple';
import { LightOnly } from '@/hooks/use-theme';
import { mockData } from '@/lib/mock';

import { HomeNav, navInsets } from '../HomeNav';
import { PUBLIC_WIDE } from '../palette';
import { type AboutPage, BUILT_IN_ABOUT } from './about';
import { useSiteAbout } from './about-api';
import { AboutHero, AboutStats, type Gutter } from './AboutHero';
import { AboutJoin, AboutPartners } from './AboutPartners';
import { AboutReach } from './AboutReach';
import { AboutStory } from './AboutStory';

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <LightOnly>
      <SafeAreaView style={s.safe} edges={['top', 'left', 'right']}>
        <HomeNav active="About" />
        <PageScroll style={s.scroll} contentContainerStyle={s.content}>
          {children}
        </PageScroll>
      </SafeAreaView>
    </LightOnly>
  );
}

/** The page runs from the top bar's logo to its last button, on every width. */
export function AboutView({ page, wide, gutter }: { page: AboutPage; wide: boolean; gutter: Gutter }) {
  return (
    <>
      <AboutHero page={page} wide={wide} gutter={gutter} />
      <View style={[s.column, wide && s.columnWide, { paddingLeft: gutter.left, paddingRight: gutter.right }]}>
        <AboutStats stats={page.stats} wide={wide} />
        <AboutStory page={page} wide={wide} />
        <AboutReach page={page} wide={wide} />
        <AboutPartners page={page} wide={wide} />
        <AboutJoin page={page} wide={wide} />
      </View>
    </>
  );
}

/** A real build: the page Maple stored, or the built-in About until it stores one. */
function LiveAbout({ wide, gutter }: { wide: boolean; gutter: Gutter }) {
  const stored = useSiteAbout();
  if (stored === undefined) return <Loading label="Loading the About page" />;
  return <AboutView page={stored ?? BUILT_IN_ABOUT} wide={wide} gutter={gutter} />;
}

export function AboutScreen() {
  const sample = useMemo(() => mockData()?.publicPages.aboutPage, []);
  const { width } = useWindowDimensions();
  const wide = width >= PUBLIC_WIDE;
  const gutter = navInsets(width);
  return <Frame>{sample ? <AboutView page={sample} wide={wide} gutter={gutter} /> : <LiveAbout wide={wide} gutter={gutter} />}</Frame>;
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Maple.surface },
  scroll: { backgroundColor: Maple.canvas },
  content: { paddingBottom: Space.xxxl },
  column: { gap: Space.lg },
  columnWide: { gap: Space.xxl },
});
