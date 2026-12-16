import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { Button, EmptyState, Loading } from '@/components/ui';
import { CheckGroup } from '@/features/public/explore/FilterPanel';
import { HomeNav } from '@/features/public/HomeNav';
import { Brand, PUBLIC_WIDE } from '@/features/public/palette';
import { ShortCard } from '@/features/public/shorts/ShortCard';
import { ShortPlayer } from '@/features/public/shorts/ShortPlayer';
import { ShortsViewer } from '@/features/public/shorts/ShortsViewer';
import { ShortsHero } from '@/features/public/shorts/ShortsHero';
import { useSiteShorts } from '@/features/public/shorts/shorts-api';
import type { ShortsPage, ShortView } from '@/features/public/shorts/shorts-data';
import { PreviewScreen } from '@/features/preview/PreviewScreen';
import { VideoSheet } from '@/features/shared/VideoSheet';
import { useAuth } from '@/lib/auth/auth-context';
import { mockData } from '@/lib/mock';
import { EMPTY_SHORT_FILTERS, filterShorts, formatCount, type ShortFilters } from '@/lib/shorts';
import { LightOnly } from '@/hooks/use-theme';
import { Maple } from '@/constants/maple';
import { PageScroll } from '@/components/shell/PageScroll';

type ListKey = 'boards' | 'levels' | 'subjects' | 'types' | 'languages';

const GROUPS: readonly { key: ListKey; title: string; field: keyof ShortView }[] = [
  { key: 'boards', title: 'Curriculum', field: 'board' },
  { key: 'levels', title: 'Grade / Level', field: 'level' },
  { key: 'subjects', title: 'Subject', field: 'subject' },
  { key: 'types', title: 'Video type', field: 'type' },
  { key: 'languages', title: 'Language', field: 'language' },
];
const SHELF = [
  { label: 'Shorts Home', icon: 'play' },
  { label: 'Trending', icon: 'chart' },
  { label: 'New', icon: 'sparkle' },
  { label: 'My Bookmarks', icon: 'star' },
  { label: 'Watched', icon: 'clock' },
  { label: 'My Learning', icon: 'book' },
] as const;
type Shelf = (typeof SHELF)[number]['label'];
/** Shelves that list the visitor's own activity, so they need an account. */
const PERSONAL: readonly Shelf[] = ['My Bookmarks', 'Watched', 'My Learning'];
/**
 * A real build keeps no views, upload dates, bookmarks or watch history for a short, so it shows only
 * the shelves that need none of them.
 */
const LIVE_SHELVES: readonly Shelf[] = ['Shorts Home', 'My Learning'];
const SIDEBAR = 240;
const NO_CLIPS: readonly ShortView[] = [];

function valuesOf(clips: readonly ShortView[], field: keyof ShortView): string[] {
  return [...new Set(clips.map((c) => String(c[field])))];
}

/** The clips a shelf lists, after the topic chip and filters. */
function onShelf<T extends ShortView>(clips: readonly T[], filters: ShortFilters, shelf: Shelf): T[] {
  const found = filterShorts(clips, filters);
  if (shelf === 'Trending') return [...found].sort((a, b) => (b.views ?? 0) - (a.views ?? 0));
  // Sample clips are listed oldest first.
  if (shelf === 'New') return [...found].reverse();
  if (shelf === 'My Bookmarks' || shelf === 'Watched') return [];
  return found;
}

/**
 * Inventory 10: the public Maple Shorts feed. The design's sample plays each clip from its own shareable
 * link; a real build lists the clips Maple stored (GET /api/v1/site/shorts/) without play, counts or the
 * trending list, since no clip has a video yet and nothing counts who watched one.
 */
export default function ShortsScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const mock = useMemo(() => mockData(), []);
  const sample = mock?.publicPages.shortsFeed;
  const live = useSiteShorts(!mock);
  // A native Modal sits above every screen, so only show the viewer while this page is in front.
  const focused = useIsFocused();
  const { width } = useWindowDimensions();
  const wide = width >= PUBLIC_WIDE;
  const [filters, setFilters] = useState<ShortFilters>(EMPTY_SHORT_FILTERS);
  const [showFilters, setShowFilters] = useState(false);
  const feed: ShortsPage | undefined = sample ?? live.data;
  const clips = feed?.clips ?? NO_CLIPS;
  const [shelf, setShelf] = useState<Shelf>('Shorts Home');
  const [trend, setTrend] = useState<string | null>(null);
  const { status } = useAuth();
  const shelves = sample ? SHELF : SHELF.filter((s) => LIVE_SHELVES.includes(s.label));
  const sampleShown = sample ? onShelf(sample.clips, filters, shelf) : [];
  const shown = sample ? sampleShown : onShelf(clips, filters, shelf);
  const openShelf = (label: Shelf) => {
    if (PERSONAL.includes(label) && status !== 'signedIn') return router.push('/sign-in');
    if (label === 'My Learning') return router.push('/');
    setShelf(label);
  };

  if (mock && !sample) {
    return <PreviewScreen title="Maple Shorts">{() => null}</PreviewScreen>;
  }

  // In the sample, the clip in the link (?id=) plays; otherwise the first one.
  const current = sample ? (sample.clips.find((c) => c.id === id) ?? sample.clips[0]) : undefined;
  // The sample's short in the link opens full screen.
  const opened = sample && id ? sample.clips.find((c) => c.id === id) : undefined;
  const select = (clipId: string) => router.setParams({ id: clipId });
  const close = () => router.setParams({ id: undefined });
  const toggle = (key: ListKey, value: string) =>
    setFilters((f) => ({ ...f, [key]: f[key].includes(value) ? f[key].filter((v) => v !== value) : [...f[key], value] }));

  const filterPanel = (
    <View style={styles.filters}>
      <View style={styles.between}>
        <Text style={styles.filtersTitle}>Filters</Text>
        <Pressable onPress={() => setFilters((f) => ({ ...EMPTY_SHORT_FILTERS, topic: f.topic }))} accessibilityRole="button">
          <Text style={styles.link}>Reset</Text>
        </Pressable>
      </View>
      {GROUPS.map((g) => (
        <CheckGroup
          key={g.key}
          group={{ title: g.title, options: valuesOf(clips, g.field).map((v) => ({ value: v, label: v })) }}
          selected={filters[g.key]}
          onToggle={(v) => toggle(g.key, v)}
        />
      ))}
    </View>
  );

  const grid = (() => {
    if (!feed && live.isError) {
      return (
        <EmptyState
          icon="alert"
          title="Maple Shorts didn’t load"
          body="Check your connection and try again."
          action={<Button label="Try again" variant="secondary" onPress={() => void live.refetch()} />}
        />
      );
    }
    if (!feed) return <Loading label="Loading Maple Shorts" />;
    if (clips.length === 0) return <EmptyState icon="play" title="No shorts yet" body="Short clips from Maple’s teachers appear here once they’re published." />;
    if (shown.length === 0) {
      if (shelf === 'My Bookmarks' || shelf === 'Watched') {
        return (
          <EmptyState
            icon={shelf === 'Watched' ? 'clock' : 'star'}
            title={shelf === 'Watched' ? 'Nothing watched yet' : 'No bookmarks yet'}
            body={shelf === 'Watched' ? 'Shorts you watch appear here so you can find them again.' : 'Tap Save on any Short to keep it here.'}
          />
        );
      }
      return <EmptyState icon="search" title="No shorts match" body="Try another topic or fewer filters." />;
    }
    return (
      <View style={styles.grid}>
        {shown.map((c) =>
          sample ? (
            <ShortCard key={c.id} clip={c} active={c.id === (wide ? opened?.id : current?.id)} onPress={() => select(c.id)} />
          ) : (
            <ShortCard key={c.id} clip={c} cropCounts />
          ),
        )}
      </View>
    );
  })();

  return (
    <LightOnly>
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <HomeNav />
      <View style={[styles.body, wide && styles.bodyWide]}>
        {wide ? (
          <ScrollView style={styles.sidebar} contentContainerStyle={styles.sidebarInner}>
            {shelves.map((s) => {
              const on = s.label === shelf;
              return (
                <Pressable key={s.label} style={[styles.shelf, on && styles.shelfOn]} onPress={() => openShelf(s.label)} accessibilityRole="link" accessibilityState={{ selected: on }}>
                  <Icon name={s.icon} size={18} color={on ? Brand.blue : Brand.body} />
                  <Text style={[styles.shelfText, on && styles.shelfTextOn]}>{s.label}</Text>
                </Pressable>
              );
            })}
            <View style={styles.rule} />
            {filterPanel}
          </ScrollView>
        ) : null}
        <PageScroll style={styles.flex} contentContainerStyle={styles.main}>
          {!wide && sample && current ? <ShortPlayer clip={current} courseSlug={sample.courseSlug} /> : null}
          <ShortsHero promises={feed?.promises ?? []} wide={wide} photo={feed?.heroPhoto} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} accessibilityRole="tablist" accessibilityLabel="Topics">
            {(feed?.topics ?? []).map((t) => {
              const on = filters.topic === t;
              return (
                <Pressable key={t} style={[styles.chip, on && styles.chipOn]} onPress={() => setFilters((f) => ({ ...f, topic: t }))} accessibilityRole="tab" accessibilityState={{ selected: on }}>
                  <Text style={[styles.chipText, on && styles.chipTextOn]}>{t}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
          {wide ? null : (
            <Pressable style={styles.filterBtn} onPress={() => setShowFilters((v) => !v)} accessibilityRole="button" accessibilityState={{ expanded: showFilters }}>
              <Text style={styles.chipText}>{showFilters ? 'Hide filters' : 'Filters'}</Text>
            </Pressable>
          )}
          {!wide && showFilters ? <View style={styles.mobilePanel}>{filterPanel}</View> : null}
          {grid}
          {sample ? (
            <>
              <Pressable onPress={() => setShelf('Trending')} accessibilityRole="link" accessibilityLabel="Show trending shorts">
                <Text style={styles.trendingTitle} accessibilityRole="header">
                  Trending This Week ›
                </Text>
              </Pressable>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.trending}>
                {sample.trending.map((t) => (
                  <Pressable key={t.title} style={styles.trend} onPress={() => setTrend(t.title)} accessibilityRole="button" accessibilityLabel={`Play ${t.title}`}>
                    <View style={styles.trendThumb}>
                      <Icon name="play" size={18} color={Brand.surface} />
                    </View>
                    <View>
                      <Text style={styles.trendText}>{t.title}</Text>
                      <Text style={styles.muted}>{`${formatCount(t.views)} views`}</Text>
                    </View>
                  </Pressable>
                ))}
              </ScrollView>
            </>
          ) : null}
        </PageScroll>
      </View>
      {sample ? <VideoSheet visible={trend != null} title={trend ?? ''} seconds={60} onClose={() => setTrend(null)} /> : null}
      {/* An opened short plays full screen, YouTube Shorts style; no side player on the web. */}
      {sample && opened && focused ? (
        <ShortsViewer
          clips={sampleShown.some((c) => c.id === opened.id) ? sampleShown : sample.clips}
          startId={opened.id}
          courseSlug={sample.courseSlug}
          onChange={select}
          onClose={close}
        />
      ) : null}
    </SafeAreaView>
    </LightOnly>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Brand.surface },
  body: { flex: 1, backgroundColor: Brand.canvas },
  bodyWide: { flexDirection: 'row' },
  flex: { flex: 1 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sidebar: { width: SIDEBAR, flexGrow: 0, backgroundColor: Brand.surface, borderRightWidth: 1, borderRightColor: Brand.line },
  sidebarInner: { padding: 16, gap: 4 },
  shelf: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 8 },
  shelfOn: { backgroundColor: Brand.blueSoft },
  shelfText: { fontSize: 14, color: Brand.body },
  shelfTextOn: { color: Brand.blue, fontWeight: '600' },
  rule: { height: 1, backgroundColor: Brand.line, marginVertical: 12 },
  filters: { gap: 16 },
  filtersTitle: { fontSize: 15, fontWeight: '700', color: Brand.ink },
  link: { fontSize: 13, fontWeight: '600', color: Brand.blue },
  main: { padding: 20, gap: 16 },
  chips: { gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8, backgroundColor: Brand.surface, borderWidth: 1, borderColor: Brand.line },
  chipOn: { backgroundColor: Brand.blue, borderColor: Brand.blue },
  chipText: { fontSize: 13, fontWeight: '500', color: Brand.ink },
  chipTextOn: { color: Brand.surface, fontWeight: '600' },
  filterBtn: { alignSelf: 'flex-start', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8, borderWidth: 1, borderColor: Brand.line, backgroundColor: Brand.surface },
  mobilePanel: { padding: 16, borderRadius: 12, backgroundColor: Brand.surface, borderWidth: 1, borderColor: Brand.line },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  trendingTitle: { fontSize: 17, fontWeight: '700', color: Brand.ink, marginTop: 8 },
  trending: { gap: 20 },
  trend: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  trendThumb: { width: 64, height: 44, borderRadius: 6, backgroundColor: Maple.blueHover, alignItems: 'center', justifyContent: 'center' },
  trendText: { fontSize: 13, fontWeight: '600', color: Brand.ink },
  muted: { fontSize: 12, color: Brand.muted },
});
