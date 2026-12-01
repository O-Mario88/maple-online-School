import { router, useLocalSearchParams } from 'expo-router';
import { type ComponentRef, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { type LayoutChangeEvent, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, EmptyState, Loading } from '@/components/ui';
import { HomeNav } from '@/features/public/HomeNav';
import { Brand, PUBLIC_WIDE } from '@/features/public/palette';
import { BookingCard } from '@/features/public/teacher/BookingCard';
import { TeacherHeader } from '@/features/public/teacher/TeacherHeader';
import { AboutCard, CoursesRow, CredentialsCard, ReviewsRow, ShortsRow } from '@/features/public/teacher/TeacherSections';
import { useStorefront } from '@/features/public/teacher/storefront-api';
import type { TeacherPage } from '@/features/public/teacher/types';
import { parseHandle } from '@/lib/booking';
import { LightOnly } from '@/hooks/use-theme';
import { mockData } from '@/lib/mock';
import { PageScroll } from '@/components/shell/PageScroll';
import { prefersReducedMotion } from '@/lib/motion';

const MAX_WIDTH = 1440;
const BOOKING = 420;
// For useSyncExternalStore: false while the static page renders and hydrates, true once the browser draws.
const NEVER_CHANGES = () => () => undefined;
const IN_BROWSER = () => true;
const ON_SERVER = () => false;

type Section = 'about' | 'courses' | 'shorts' | 'reviews';
// Tabs carry their counts ("Subjects (8)"), so each is matched by the words it starts with.
const TAB_SECTION: readonly (readonly [string, Section])[] = [
  ['Subjects', 'courses'],
  ['Maple Shorts', 'shorts'],
  ['Reviews', 'reviews'],
];

function sectionFor(label: string): Section {
  return TAB_SECTION.find(([prefix]) => label.startsWith(prefix))?.[1] ?? 'about';
}

function NotFound({ wide }: { wide: boolean }) {
  return (
    <LightOnly>
    <SafeAreaView style={styles.safe}>
      <HomeNav wide={wide} />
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
        <HomeNav wide={wide} active="For Teachers" />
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
        <HomeNav wide={wide} active="For Teachers" />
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
  const params = useLocalSearchParams<{ handle?: string; ref?: string }>();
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
  const t: TeacherPage | null = mock ? mock.publicPages.teacherStorefront : live.status === 'ready' ? live.page : null;
  if (t === null || handle !== t.handle) return <NotFound wide={wide} />;
  return <Storefront t={t} wide={wide} refParam={params.ref} />;
}

function Storefront({ t, wide, refParam }: { t: TeacherPage; wide: boolean; refParam: string | undefined }) {
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [offsets, setOffsets] = useState<Partial<Record<Section, number>>>({});
  const [tab, setTab] = useState('Overview');

  const mark = (s: Section) => (e: LayoutChangeEvent) => {
    const y = e.nativeEvent.layout.y;
    setOffsets((o) => ({ ...o, [s]: y }));
  };
  const jump = (label: string) => {
    setTab(label);
    const y = offsets[sectionFor(label)];
    if (y !== undefined) scroll.current?.scrollTo({ y: Math.max(y - 12, 0), animated: !prefersReducedMotion() });
  };
  const bookable = t.booking.modes.length > 0;
  const booking = <BookingCard t={t} refParam={refParam} />;

  return (
    <LightOnly>
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <HomeNav wide={wide} active="For Teachers" />
      <PageScroll ref={scroll} contentContainerStyle={styles.page}>
        <View style={styles.inner}>
          <TeacherHeader t={t} wide={wide} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
            {t.tabs.map((label) => {
              const on = label === tab;
              return (
                <Pressable key={label} style={[styles.tab, on && styles.tabOn]} onPress={() => jump(label)} accessibilityRole="tab" accessibilityState={{ selected: on }}>
                  <Text style={[styles.tabText, on && styles.tabTextOn]}>{label}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
          <View style={[styles.cols, wide && styles.colsWide]}>
            <View style={[styles.main, wide && styles.flex]}>
              <View style={[styles.cols, wide && styles.colsWide]} onLayout={mark('about')}>
                <View style={wide ? styles.flex : undefined}>
                  <AboutCard t={t} wide={wide} />
                </View>
                {wide ? null : booking}
                {t.credentials.length > 0 ? (
                  <View style={wide ? styles.flex : undefined}>
                    <CredentialsCard t={t} />
                  </View>
                ) : null}
              </View>
              <View style={[styles.cols, wide && styles.colsWide]}>
                {t.courses.length > 0 ? (
                  <View style={wide ? styles.flex : undefined} onLayout={mark('courses')}>
                    <CoursesRow t={t} />
                  </View>
                ) : null}
                {t.shorts.length > 0 ? (
                  <View style={wide ? styles.shortsCol : undefined} onLayout={mark('shorts')}>
                    <ShortsRow t={t} />
                  </View>
                ) : null}
              </View>
            </View>
            {wide && bookable ? <View style={styles.booking}>{booking}</View> : null}
          </View>
          {t.reviews.length > 0 ? (
            <View style={styles.reviews} onLayout={mark('reviews')}>
              <ReviewsRow t={t} />
            </View>
          ) : null}
        </View>
      </PageScroll>
    </SafeAreaView>
    </LightOnly>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Brand.surface },
  page: { backgroundColor: Brand.canvas, paddingBottom: 48 },
  inner: { width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', gap: 20 },
  flex: { flex: 1 },
  tabs: { gap: 4, paddingHorizontal: 20 },
  tab: { paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabOn: { borderBottomColor: Brand.blue },
  tabText: { fontSize: 14, color: Brand.ink },
  tabTextOn: { color: Brand.blue, fontWeight: '600' },
  cols: { gap: 20, paddingHorizontal: 20 },
  colsWide: { flexDirection: 'row', alignItems: 'flex-start' },
  main: { gap: 20, marginHorizontal: -20 },
  shortsCol: { width: 330 },
  booking: { width: BOOKING },
  reviews: { paddingHorizontal: 20 },
});
