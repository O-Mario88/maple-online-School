import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState, useSyncExternalStore } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, EmptyState, Loading } from '@/components/ui';
import { HomeNav } from '@/features/public/HomeNav';
import { Brand, PUBLIC_WIDE } from '@/features/public/palette';
import { BookingCard } from '@/features/public/teacher/BookingCard';
import { TeacherHeader } from '@/features/public/teacher/TeacherHeader';
import { AboutCard, ReviewsStrip } from '@/features/public/teacher/TeacherOverview';
import { sectionFor, TabPanel, tabParts } from '@/features/public/teacher/TeacherSections';
import { useRegister } from '@/features/public/teacher/sessions';
import { useStorefront } from '@/features/public/teacher/storefront-api';
import type { TeacherPage } from '@/features/public/teacher/types';
import { parseHandle } from '@/lib/booking';
import { LightOnly } from '@/hooks/use-theme';
import { mockData } from '@/lib/mock';
import { PageScroll } from '@/components/shell/PageScroll';

const MAX_WIDTH = 1440;
const BOOKING = 440;
// For useSyncExternalStore: false while the static page renders and hydrates, true once the browser draws.
const NEVER_CHANGES = () => () => undefined;
const IN_BROWSER = () => true;
const ON_SERVER = () => false;

function NotFound({ wide }: { wide: boolean }) {
  return (
    <LightOnly>
    <SafeAreaView style={styles.safe}>
      <HomeNav />
      <EmptyState
        icon="search"
        title="Page not found"
        body="Check the link, or find a teacher from the catalogue."
        action={<Button label="Explore" variant="secondary" compact onPress={() => router.push('/explore')} />}
      />
    </SafeAreaView>
    </LightOnly>
  );
}

function LoadFailed({ wide, retry }: { wide: boolean; retry: () => void }) {
  return (
    <LightOnly>
      <SafeAreaView style={styles.safe}>
        <HomeNav active="For Teachers" />
        <EmptyState
          icon="alert"
          title="We couldn't load this teacher"
          body="Check your connection and try again."
          action={<Button label="Try again" variant="secondary" compact onPress={retry} />}
        />
      </SafeAreaView>
    </LightOnly>
  );
}

function LoadingPage({ wide }: { wide: boolean }) {
  return (
    <LightOnly>
      <SafeAreaView style={styles.safe}>
        <HomeNav active="For Teachers" />
        <Loading label="Loading this teacher" />
      </SafeAreaView>
    </LightOnly>
  );
}

/**
 * Inventory 11: a teacher's public storefront at /@handle. Only @handles
 * match here; any other unknown address shows "Page not found". Sample builds
 * draw the design's sample teacher; real builds draw the teacher's storefront
 * from the API (useStorefront).
 */
export default function TeacherStorefrontScreen() {
  const params = useLocalSearchParams<{ handle?: string }>();
  const mock = useMemo(() => mockData(), []);
  const { width } = useWindowDimensions();
  const wide = width >= PUBLIC_WIDE;
  const handle = parseHandle(params.handle);
  const live = useStorefront(handle, !mock);
  // The static page is rendered without the handle; draw the same loading page until the browser takes over (no hydration mismatch).
  const mounted = useSyncExternalStore(NEVER_CHANGES, IN_BROWSER, ON_SERVER);

  if (!mounted) return <LoadingPage wide={wide} />;
  if (!handle) return <NotFound wide={wide} />;
  if (!mock && live.status === 'loading') return <LoadingPage wide={wide} />;
  if (!mock && live.status === 'failed') return <LoadFailed wide={wide} retry={live.retry} />;
  // The design build draws the mockup's teacher (Sarah N.) and the older sample storefront at their own handles.
  const sample = mock ? [mock.publicPages.teacherPage, mock.publicPages.teacherStorefront].find((p) => p.handle === handle) : undefined;
  const t: TeacherPage | null = mock ? ((sample as TeacherPage | undefined) ?? null) : live.status === 'ready' ? live.page : null;
  if (t === null || handle !== t.handle) return <NotFound wide={wide} />;
  return <Storefront t={t} wide={wide} live={!mock} />;
}

function Storefront({ t, wide, live }: { t: TeacherPage; wide: boolean; live: boolean }) {
  const [tab, setTab] = useState('Overview');
  const section = sectionFor(tab);
  const { registered, register } = useRegister(t.handle, live);
  const onRegister = (u: Parameters<typeof register>[0]) => void register(u);
  // "View all" opens the tab whose words it names, where the page has one.
  const open = (words: string) => setTab(t.tabs.find((label) => label.startsWith(words)) ?? tab);
  const bookable = t.booking.modes.length > 0;
  const booking = <BookingCard t={t} />;
  const panel =
    section === 'overview' ? (
      <AboutCard t={t} wide={wide} open={open} registered={registered} onRegister={onRegister} />
    ) : (
      <TabPanel section={section} t={t} wide={wide} registered={registered} onRegister={onRegister} />
    );
  const bookingHere = bookable && (wide || section === 'overview' || section === 'tutoring');

  return (
    <LightOnly>
      <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
        <HomeNav active="For Teachers" />
        <PageScroll contentContainerStyle={styles.page}>
          <View style={styles.inner}>
            <TeacherHeader t={t} wide={wide} />
            <View style={styles.tabBar}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.tabs, wide && styles.tabsWide]}>
                {t.tabs.map((label) => {
                  const on = label === tab;
                  const [words, count] = tabParts(label);
                  return (
                    <Pressable
                      key={label}
                      style={[styles.tab, on && styles.tabOn]}
                      onPress={() => setTab(label)}
                      accessibilityRole="tab"
                      accessibilityLabel={count ? `${words}, ${count}` : words}
                      accessibilityState={{ selected: on }}>
                      <Text style={[styles.tabText, on && styles.tabTextOn]}>{words}</Text>
                      {count ? <Text style={styles.count}>{count}</Text> : null}
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
            <View style={[styles.body, wide && styles.bodyWide]}>
              <View style={[styles.cols, wide && styles.colsWide]}>
                <View style={wide ? styles.flex : styles.stack}>
                  {panel}
                  {!wide && bookingHere ? booking : null}
                </View>
                {wide && bookingHere ? <View style={styles.booking}>{booking}</View> : null}
              </View>
              {section === 'overview' && t.reviews.length > 0 ? <ReviewsStrip t={t} wide={wide} /> : null}
            </View>
          </View>
        </PageScroll>
      </SafeAreaView>
    </LightOnly>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Brand.surface },
  page: { backgroundColor: Brand.canvas, paddingBottom: 48 },
  inner: { width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center' },
  flex: { flex: 1 },
  stack: { gap: 20 },
  tabBar: { backgroundColor: Brand.surface, borderBottomWidth: 1, borderBottomColor: Brand.line },
  tabs: { gap: 4, paddingHorizontal: 12 },
  tabsWide: { gap: 26, paddingHorizontal: 44 },
  tab: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 13, borderBottomWidth: 3, borderBottomColor: 'transparent' },
  tabOn: { borderBottomColor: Brand.blue },
  tabText: { fontSize: 16, color: Brand.ink },
  tabTextOn: { color: Brand.blue, fontWeight: '700' },
  count: { fontSize: 13, color: Brand.body, backgroundColor: Brand.canvas, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, overflow: 'hidden' },
  body: { gap: 20, padding: 16 },
  bodyWide: { paddingHorizontal: 52, paddingTop: 22 },
  cols: { gap: 20 },
  colsWide: { flexDirection: 'row', alignItems: 'flex-start' },
  booking: { width: BOOKING },
});
