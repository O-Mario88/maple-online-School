import { router } from 'expo-router';
import { lazy, Suspense, useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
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
import { PUBLIC_PREVIEWS } from '@/lib/public-previews';
import { LightOnly } from '@/hooks/use-theme';
import { Maple } from '@/constants/maple';
import { PageScroll } from '@/components/shell/PageScroll';

/** The live classes come from the API after the page opens, so their strip loads then too. */
const LiveStrip = lazy(() => import('@/features/public/LiveStrip').then((m) => ({ default: m.LiveStrip })));
/** The sample lesson sits below the hero and live classes, so it loads after the page (its own script on the web). */
const TryLesson = lazy(() => import('@/features/public/TryLesson').then((m) => ({ default: m.TryLesson })));

/** From this width the page is the reference itself, scaled to fit. */
const DESKTOP_MIN = 1200;
/** Tablets get the phone column, centred, no wider than this. */
const COLUMN_MAX = 720;
const PAGE_SKY = Maple.canvas;

function DesignFooter() {
  return (
    <View style={styles.footer}>
      <Text style={styles.footNote}>Design preview · sample data. More public pages:</Text>
      <View style={styles.footLinks}>
        {PUBLIC_PREVIEWS.filter((p) => p.href !== '/welcome').map((p) => (
          <Pressable key={p.href} accessibilityRole="link" onPress={() => router.push(p.href)}>
            <Text style={styles.footLink}>{p.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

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
          {mock ? <DesignFooter /> : null}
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
  footer: { marginHorizontal: 20, marginTop: 24, gap: 8 },
  footNote: { fontSize: 12, color: Maple.secondary },
  footLinks: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  footLink: { fontSize: 13, fontWeight: '600', color: Maple.blue },
});
