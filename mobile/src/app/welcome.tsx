import { lazy, Suspense, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';
import { SafeAreaView } from 'react-native-safe-area-context';

import { HomeHeroDesktop, HomeHeroPhone } from '@/features/public/HomeHero';
import { HomeNav } from '@/features/public/HomeNav';
import { RefScale } from '@/features/public/home/RefScale';
import { HOME_CONTENT } from '@/features/public/home/content';
import { usePublicLiveClasses } from '@/features/public/home/live-classes';
import { useSiteHome } from '@/features/public/home/site-home';
import { Loading } from '@/components/ui/primitives';
import type { Landing } from '@/features/public/home/types';
import { mockData } from '@/lib/mock';
import { LightOnly } from '@/hooks/use-theme';
import { Maple } from '@/constants/maple';
import { PageScroll } from '@/components/shell/PageScroll';

/** The live classes come from the API after the page opens, so their strip loads then too. */
const LiveStrip = lazy(() => import('@/features/public/LiveStrip').then((m) => ({ default: m.LiveStrip })));
/** The sample lesson sits below the hero and live classes, so it loads after the page (its own script on the web). */
const TryLesson = lazy(() => import('@/features/public/TryLesson').then((m) => ({ default: m.TryLesson })));
/** Only a design build has these links, so the real home page doesn't carry them. */
const DesignFooter = lazy(() => import('@/features/public/DesignFooter').then((m) => ({ default: m.DesignFooter })));

/** From this width the page is the reference itself, scaled to fit. */
const DESKTOP_MIN = 1200;
/** Tablets get the phone column, centred, no wider than this. */
const COLUMN_MAX = 720;
const PAGE_SKY = Maple.canvas;

/** Inventory 1, 6 and 7: the public home page, built to the homepage reference. */
export default function WelcomeScreen() {
  const mock = useMemo(() => mockData(), []);
  const { width } = useWindowDimensions();
  const desktop = width >= DESKTOP_MIN;
  // One page for both builds (D17): the design's sample data, or the API's homepage (seeded from the
  // design locally) and its live classes; the built-in content stands in until the API has a homepage.
  const site = useSiteHome(!mock);
  const live = usePublicLiveClasses(!mock);
  if (!mock && site === undefined) {
    return (
      <LightOnly>
        <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
          <HomeNav active="Home" />
          <Loading label="Loading Maple" />
        </SafeAreaView>
      </LightOnly>
    );
  }
  const landing: Landing = mock ? mock.publicPages.landing : { ...(site ?? HOME_CONTENT), liveClasses: live };
  const hasLive = landing.liveClasses.length > 0;
  const column = Math.min(width, COLUMN_MAX);

  return (
    <LightOnly>
      <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
        <HomeNav active="Home" />
        <PageScroll style={styles.scroll} contentContainerStyle={styles.page}>
          {desktop ? (
            <RefScale width={width}>
              <HomeHeroDesktop landing={landing} />
              {hasLive ? (
                <Suspense fallback={null}>
                  <LiveStrip classes={landing.liveClasses} />
                </Suspense>
              ) : null}
              <View style={styles.deskGap} />
              <Suspense fallback={null}>
                <TryLesson lesson={landing.sampleLesson} />
              </Suspense>
            </RefScale>
          ) : (
            <View style={[styles.column, { width: column }]}>
              <HomeHeroPhone landing={landing} width={column} />
              {hasLive ? (
                <Suspense fallback={null}>
                  <LiveStrip classes={landing.liveClasses} phone />
                </Suspense>
              ) : null}
              <View style={styles.phoneGap} />
              <Suspense fallback={null}>
                <TryLesson lesson={landing.sampleLesson} phone />
              </Suspense>
            </View>
          )}
          {mock ? (
            <Suspense fallback={null}>
              <DesignFooter />
            </Suspense>
          ) : null}
        </PageScroll>
      </SafeAreaView>
    </LightOnly>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Maple.surface },
  scroll: { backgroundColor: PAGE_SKY },
  page: { paddingBottom: 40 },
  column: { alignSelf: 'center' },
  deskGap: { height: 17 },
  phoneGap: { height: 16 },
});
