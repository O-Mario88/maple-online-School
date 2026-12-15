import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { useShell } from '@/components/ui';
import { BookCard, CompletedItem, ContinueItem, DoneMark, Filters, Head, Hero, Levels, MyLibrary, MySubjects, Shelf, SidePanel, Subjects } from '@/features/learner/library/ShelfParts';
import { LiveLibrary } from '@/features/learner/library/LiveLibrary';
import { type Hub, type ShelfState, useShelf } from '@/features/learner/library/useShelf';
import { HomeCanvas } from '@/features/learner/home/HomeFrame';
import { useMe } from '@/lib/auth/auth-context';
import { LibraryStatus, useLiveLibraryHub } from '@/lib/library/live';
import { mockData } from '@/lib/mock';
import { Maple, TypeScale } from '@/constants/maple';
import { PageScroll } from '@/components/shell/PageScroll';
import { PAGE_TITLE } from '@/lib/fonts/type';
import { Overlay } from '@/constants/palette';

/** The library reference's desktop (x 0–1276 of 1536, sidebar included), laid out in its pixels. */
const LIB_REF_WIDTH = 1276;
/** The body's own side margins beside the frame's sidebar strip; trimmed so it lines up with the top bar. */
const LIB_TRIM = { left: 11, right: 11 } as const;
/** Longest search a link into the library may carry. */
const MAX_QUERY = 80;
const INK = Maple.navy;
const NAVY = Maple.blueHover;
const BODY = Maple.body;
const BLUE = Maple.blue;

function Results({ s, small = false }: { s: ShelfState; small?: boolean }) {
  return (
    <View style={small ? undefined : styles.card}>
      <Head icon="search" color={BLUE} title={`Results (${s.results.length})`} sub={[s.subject, s.level, s.query && `“${s.query}”`].filter(Boolean).join(' • ')} link="Clear" onLink={s.reset} />
      {s.results.length === 0 ? <Text style={styles.empty}>No resources match. Try another level, subject or filter.</Text> : null}
      <View style={styles.grid}>
        {s.results.map((b) => (
          <BookCard key={b.id} b={b} small={small} />
        ))}
      </View>
    </View>
  );
}

function Shelves({ hub, s }: { hub: Hub; s: ShelfState }) {
  return (
    <>
      {s.searching ? <Results s={s} /> : <Shelf leaf title="Recommended for You" sub="Based on your level, recent activity and learning goals" books={s.pick(hub.recommended)} />}
      <Shelf icon="book" color={Maple.blue} title="Popular This Month" sub="Most read, viewed and loved by Maple learners" books={s.pick(hub.popular)} />
      <Shelf icon="sparkle" color={Maple.warning} title="New Arrivals" sub="Latest books and resources added to the library" books={s.pick(hub.newArrivals)} />
      <Shelf icon="people" color={Maple.successText} title="Teacher Recommended" sub="Handpicked by your teachers to support your learning" books={s.pick(hub.teacherPicks)} />
    </>
  );
}

function SideColumn({ hub, s }: { hub: Hub; s: ShelfState }) {
  return (
    <View style={styles.side}>
      <View style={styles.sideCard}>
        <MyLibrary hub={hub} />
      </View>
      <SidePanel title="Continue Reading">
        {hub.continue.length === 0 ? <Text style={styles.sideEmpty}>Nothing in progress yet. Open a book to start.</Text> : null}
        {hub.continue.map((c) => {
          const b = s.byId(c.id);
          return b ? <ContinueItem key={c.id} b={b} progress={c.progress} thumb={c.thumb} /> : null;
        })}
      </SidePanel>
      <SidePanel title="Completed" icon={<DoneMark />}>
        {hub.completed.length === 0 ? <Text style={styles.sideEmpty}>Finished reading shows here.</Text> : null}
        {hub.completed.map((c) => {
          const b = s.byId(c.id);
          return b ? <CompletedItem key={c.id} b={b} on={c.on} thumb={c.thumb} /> : null;
        })}
      </SidePanel>
      <SidePanel title="My Subjects" onAll={() => s.setSubject(undefined)}>
        <View style={styles.subjectsPad}>
          <MySubjects hub={hub} s={s} />
        </View>
      </SidePanel>
    </View>
  );
}

function Desktop({ hub, s, onFilters }: { hub: Hub; s: ShelfState; onFilters: () => void }) {
  return (
    <View style={styles.canvas}>
      <View style={styles.body}>
        <View style={styles.main}>
          {/* Filters used to sit in the page's own header, which the app's one header replaces. */}
          <Pressable style={styles.filters} onPress={onFilters} accessibilityRole="button" accessibilityLabel="Filters">
            <Icon name="grid" size={14} color={BLUE} />
            <Text style={styles.filtersText}>Filters</Text>
          </Pressable>
          <Hero hub={hub} s={s} />
          <Subjects hub={hub} s={s} />
          <Levels hub={hub} s={s} />
          <Shelves hub={hub} s={s} />
        </View>
        <SideColumn hub={hub} s={s} />
      </View>
    </View>
  );
}

/** Resource type, language and publisher filters: a panel from the left on desktop, a bottom sheet on phones. */
function FilterSheet({ hub, s, open, onClose, wide }: { hub: Hub; s: ShelfState; open: boolean; onClose: () => void; wide: boolean }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={open} animationType={wide ? 'fade' : 'slide'} transparent onRequestClose={onClose}>
      <View style={[styles.sheetBg, wide && styles.sheetBgWide, { paddingTop: insets.top + (wide ? 0 : 40) }]}>
        <Pressable style={styles.scrim} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close filters" />
        <View style={[styles.sheet, wide && styles.sheetWide, { paddingBottom: insets.bottom + 16 }]}>
          <PageScroll>
            <Filters hub={hub} s={s} />
          </PageScroll>
          <Pressable style={styles.done} onPress={onClose} accessibilityRole="button">
            <Text style={styles.doneText}>{`Show ${s.searching ? s.results.length : 'all'} resources`}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

function LevelPicker({ hub, s }: { hub: Hub; s: ShelfState }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.levelRowP}>
      <Text style={styles.levelTitleP}>Browse by Level</Text>
      <View>
        <Pressable style={styles.levelPick} onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`Level: ${s.level}`}>
          <Text style={styles.levelPickText}>{s.level}</Text>
          <Icon name="chevronDown" size={13} color={INK} />
        </Pressable>
        {open ? (
          <View style={styles.levelMenu}>
            <PageScroll>
              {hub.levels.map((lv) => (
                <Pressable
                  key={lv}
                  style={styles.levelItem}
                  onPress={() => {
                    s.setLevel(lv);
                    setOpen(false);
                  }}
                  accessibilityRole="menuitem">
                  <Text style={[styles.levelItemText, lv === s.level && styles.levelOn]}>{lv}</Text>
                </Pressable>
              ))}
            </PageScroll>
          </View>
        ) : null}
      </View>
    </View>
  );
}

function Phone({ hub, avatar, s, onFilters }: { hub: Hub; avatar?: number; s: ShelfState; onFilters: () => void }) {
  const first = hub.continue[0];
  const firstBook = first ? s.byId(first.id) : undefined;
  const done = hub.completed[0];
  const doneBook = done ? s.byId(done.id) : undefined;
  return (
    <View style={styles.phoneRoot}>
      <PageScroll contentContainerStyle={styles.phone} keyboardShouldPersistTaps="handled">
        <View>
          <Text style={styles.titleP} {...PAGE_TITLE}>
            Digital Library
          </Text>
          <Text style={styles.subP}>Read. Explore. Learn. Grow.</Text>
        </View>
        <View style={styles.searchRowP}>
          <View style={styles.searchP}>
            <Icon name="search" size={15} color={BODY} />
            <TextInput style={styles.searchInputP} value={s.query} onChangeText={s.setQuery} placeholder="Search books, topics or authors..." placeholderTextColor={Maple.secondary} accessibilityLabel="Search the library" />
          </View>
          <Pressable style={styles.filterBtnP} onPress={onFilters} accessibilityRole="button" accessibilityLabel="Filters">
            <Icon name="listBullet" size={17} color={INK} />
          </Pressable>
        </View>
        <MySubjects hub={hub} s={s} phone />
        <LevelPicker hub={hub} s={s} />
        {s.searching ? <Results s={s} small /> : <Shelf small leaf title="Recommended for You" books={s.pick(hub.recommended)} />}
        <Shelf small leaf title="Popular This Month" books={s.pick(hub.popular)} />
        <View>
          <Head leaf icon="book" color={NAVY} title="Continue Reading" link="See All" />
          {first && firstBook ? <ContinueItem b={firstBook} progress={first.progress} thumb={first.thumb} /> : <Text style={styles.sideEmpty}>Nothing in progress yet. Open a book to start.</Text>}
        </View>
        <View>
          <View style={styles.doneHeadP}>
            <DoneMark />
            <Text style={styles.doneTitleP}>Completed</Text>
          </View>
          {done && doneBook ? <CompletedItem b={doneBook} on={done.on} thumb={done.thumb} /> : <Text style={styles.sideEmpty}>Finished reading shows here.</Text>}
        </View>
        <View style={styles.gapP}>
          <Head leaf icon="library" color={NAVY} title="My Subjects" link="See All" onLink={() => s.setSubject(undefined)} />
          <MySubjects hub={hub} s={s} phone />
        </View>
      </PageScroll>
    </View>
  );
}

export default function LibraryHubScreen() {
  const mock = useMemo(() => mockData(), []);
  // Real builds: learners get the designed library on the API's items. Design builds, and the app on the
  // local design database (which loads the same sample shelves from it), keep the reference's shelves.
  if (!mock) return <LiveLibraryScreen />;
  return <LibraryView hub={mock.learner.libraryHub} avatar={mock.learner.learnerHome.avatar} />;
}

/** Learners get the designed library; teachers, school staff and parents keep the library with their upload and reading-list tools. */
function LiveLibraryScreen() {
  const me = useMe();
  if (me.data && me.data.role !== 'student') return <LiveLibrary />;
  return <LiveLearnerLibrary />;
}

function LiveLearnerLibrary() {
  const live = useLiveLibraryHub();
  if (!live.hub) return <LibraryStatus pending={live.pending} error={live.error} />;
  return <LibraryView hub={live.hub} />;
}

function LibraryView({ hub, avatar }: { hub: Hub; avatar?: number }) {
  const params = useLocalSearchParams<{ subject?: string; q?: string; publisher?: string; type?: string }>();
  const subject = hub.subjects.some((x) => x.name === params.subject) ? params.subject : undefined;
  const publisher = hub.filters.publishers.find((x) => x === params.publisher);
  // A kind of resource the shelf has ("E-books"), as the Past Papers side menu links to it.
  const type = hub.filters.types.find(([t]) => t === params.type)?.[0];
  const s = useShelf(hub, { subject, query: typeof params.q === 'string' ? params.q.slice(0, MAX_QUERY) : undefined, publisher, type });
  const { wide } = useShell();
  const [filters, setFilters] = useState(false);
  const sheet = <FilterSheet hub={hub} s={s} open={filters} onClose={() => setFilters(false)} wide={wide} />;
  if (!wide)
    return (
      <>
        <Phone hub={hub} avatar={avatar} s={s} onFilters={() => setFilters(true)} />
        {sheet}
      </>
    );
  return (
    <PageScroll style={styles.deskBg}>
      <HomeCanvas refWidth={LIB_REF_WIDTH} trim={LIB_TRIM}>
        <Desktop hub={hub} s={s} onFilters={() => setFilters(true)} />
      </HomeCanvas>
      {sheet}
    </PageScroll>
  );
}

const styles = StyleSheet.create({
  sideEmpty: { ...TypeScale.meta, paddingHorizontal: 12, paddingBottom: 10, color: BODY },
  deskBg: { backgroundColor: Maple.blueSoft },
  canvas: { width: LIB_REF_WIDTH, minHeight: 1024, backgroundColor: Maple.blueSoft },
  body: { flexDirection: 'row', gap: 15, paddingTop: 56, paddingLeft: 198, paddingRight: 11, paddingBottom: 20 },
  main: { width: 827, gap: 10 },
  filters: { alignSelf: 'flex-start', height: 30, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, borderRadius: 15, borderWidth: 1, borderColor: Maple.blueSelected, backgroundColor: Maple.surface },
  filtersText: { ...TypeScale.meta, fontWeight: '600', color: BLUE },
  side: { flex: 1, gap: 10, paddingTop: 10 },
  sideCard: { paddingHorizontal: 14, paddingVertical: 12, borderRadius: 8, borderWidth: 1, borderColor: Maple.blueSelected, backgroundColor: Maple.surface },
  subjectsPad: { paddingBottom: 8 },
  card: { padding: 12, borderRadius: 8, borderWidth: 1, borderColor: Maple.blueSelected, backgroundColor: Maple.surface },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 7.5, marginTop: 12 },
  empty: { ...TypeScale.meta, paddingVertical: 24, color: Maple.secondary, textAlign: 'center' },
  phoneRoot: { flex: 1, backgroundColor: Maple.surface },
  phone: { gap: 16, padding: 16, paddingBottom: 110 },
  titleP: { ...TypeScale.pageTitle, fontWeight: '800', color: Maple.navy, letterSpacing: -0.4 },
  subP: { ...TypeScale.bodySecondary, marginTop: 2, color: Maple.secondary },
  searchRowP: { flexDirection: 'row', gap: 8 },
  searchP: { flex: 1, height: 38, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, borderRadius: 8, borderWidth: 1, borderColor: Maple.blueLine, backgroundColor: Maple.surface },
  searchInputP: { ...TypeScale.meta, flex: 1, height: 36, color: INK },
  filterBtnP: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 8, borderWidth: 1, borderColor: Maple.blueLine, backgroundColor: Maple.surface },
  levelRowP: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', zIndex: 3 },
  levelTitleP: { ...TypeScale.cardTitle, fontWeight: '700', color: Maple.navy, letterSpacing: -0.2 },
  levelPick: { width: 120, height: 30, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 10, borderRadius: 6, borderWidth: 1, borderColor: Maple.blueLine, backgroundColor: Maple.surface },
  levelPickText: { ...TypeScale.meta, fontWeight: '600', color: Maple.navy },
  levelMenu: { position: 'absolute', top: 34, right: 0, width: 120, maxHeight: 260, paddingVertical: 4, borderRadius: 8, borderWidth: 1, borderColor: Maple.blueSelected, backgroundColor: Maple.surface, zIndex: 4 },
  levelItem: { height: 28, justifyContent: 'center', paddingHorizontal: 10 },
  levelItemText: { ...TypeScale.meta, fontWeight: '500', color: INK },
  levelOn: { color: BLUE, fontWeight: '700' },
  doneHeadP: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  doneTitleP: { ...TypeScale.cardTitle, fontWeight: '700', color: Maple.navy, letterSpacing: -0.2 },
  gapP: { gap: 12 },
  sheetBg: { flex: 1, justifyContent: 'flex-end', backgroundColor: Overlay.tint080C14A50 },
  sheetBgWide: { justifyContent: 'flex-start', alignItems: 'flex-start' },
  scrim: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  sheet: { maxHeight: '85%', padding: 16, borderTopLeftRadius: 16, borderTopRightRadius: 16, backgroundColor: Maple.surface },
  sheetWide: { width: 300, height: '100%', maxHeight: '100%', borderTopLeftRadius: 0, borderTopRightRadius: 12, borderBottomRightRadius: 12 },
  done: { height: 44, alignItems: 'center', justifyContent: 'center', marginTop: 12, borderRadius: 8, backgroundColor: Maple.blue },
  doneText: { ...TypeScale.button, color: Maple.surface },
});
