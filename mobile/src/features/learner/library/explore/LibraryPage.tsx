/**
 * The learner's Digital Library (Edwin's audit, 23 Dec 2026): the Accounting page's heading, which Edwin made every
 * page's standard the same day, the reader's tools, Continue reading first, what their teachers set, then Explore books. It lays out on the width it has, with no fixed
 * reference canvas, so nothing overlaps or breaks at any width; cards keep a minimum width and the grid drops a
 * column instead of squeezing them.
 */
import { router } from 'expo-router';
import { type ComponentRef, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { PageScroll } from '@/components/shell/PageScroll';
import { useContentWidth, useShell } from '@/components/ui';
import { Maple, TypeScale } from '@/constants/maple';
import { PickMenu } from '@/features/command/users-growth/PickMenu';
import { PageHead } from '@/features/school/kit/AdminKit';
import { PAGE_GUTTER, PAGE_GUTTER_PHONE, PAGE_MAX_WIDTH, PAGE_TOP } from '@/lib/layout';
import { paginate, sortBooks, type SortKey } from '@/lib/library/explore';
import type { ShelfBook } from '@/lib/library/hub';
import type { StudyCard } from '@/lib/library/recommend';
import { prefersReducedMotion } from '@/lib/motion';

import { type Hub, useShelf } from '../useShelf';
import { ContinueReading, SectionHead } from './ContinueReading';
import { COLUMN_GAP, ExploreBooks, GRID_GAP, pageSizeFor } from './ExploreBooks';
import { FILTER_COLUMN, FilterColumn, FilterSheet } from './FilterSheet';
import { Recommendations } from './Recommendations';
import { CARD_MIN_WIDTH, ResourceCard } from './ResourceCard';

/** A phone page's space above its title; wider screens use the Accounting page's PAGE_TOP. */
const TOP_PHONE = 16;

export const openBook = (id: string) => router.push({ pathname: '/learn/library/[id]', params: { id } });
const openShelfBook = (b: ShelfBook) => openBook(b.id);

export interface LibraryStart {
  subject?: string;
  query?: string;
  publisher?: string;
  type?: string;
}

interface LibraryPageProps {
  hub: Hub;
  start: LibraryStart;
  crumbs: readonly string[];
  firstName?: string;
  /** Adds a book to My Books or takes it out. */
  onSave?: (b: ShelfBook) => void;
  /** What to study next and why: teachers' tasks, then weak topics. None draws no section. */
  study?: readonly StudyCard[];
  /** Tells the teacher who set a task that the learner opened it. */
  onStudyOpened?: (id: string) => void;
}

/** The reader's own shelf, in one menu: My Books narrows Explore books; the rest open where they live. */
function ReadingTools({ hub, onMyBooks }: { hub: Hub; onMyBooks: () => void }) {
  const current = hub.continue[0]?.id;
  const meta = (title: string) => hub.myLibrary.find((m) => m.title === title)?.meta;
  const picks = [
    { key: 'saved', label: `My Books${meta('My Books') ? ` · ${meta('My Books')}` : ''}`, icon: 'library' as const },
    { key: 'bookmarks', label: `Bookmarks${meta('Bookmarks') ? ` · ${meta('Bookmarks')}` : ''}`, icon: 'bookmark' as const },
    { key: 'notes', label: `Notes & highlights${meta('Notes & Highlights') ? ` · ${meta('Notes & Highlights')}` : ''}`, icon: 'notes' as const },
    { key: 'downloads', label: 'Downloads', icon: 'download' as const },
    { key: 'papers', label: 'Past papers', icon: 'clipboard' as const },
  ];
  const onPick = (key: string) => {
    if (key === 'saved') onMyBooks();
    else if (key === 'downloads') router.push('/learn/offline');
    else if (key === 'papers') router.push('/learn/past-papers');
    // Bookmarks and notes live in the book being read.
    else if (current) openBook(current);
  };
  return (
    <View style={styles.tools}>
      <PickMenu label="My reading tools" picks={picks} onPick={onPick}>
        <View style={styles.toolsButton}>
          <Text style={styles.toolsText}>My reading tools</Text>
          <Icon name="chevronDown" size={14} color={Maple.navy} />
        </View>
      </PickMenu>
    </View>
  );
}

function TeacherPicks({ books, onSave }: { books: readonly ShelfBook[]; onSave?: (b: ShelfBook) => void }) {
  if (books.length === 0) return null;
  return (
    <View style={styles.section}>
      <SectionHead title="Set by your teachers">
        <Text style={styles.note}>Reading your teachers chose for your classes</Text>
      </SectionHead>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pickRow}>
        {books.map((b) => (
          <ResourceCard key={b.id} b={b} width={CARD_MIN_WIDTH + 24} onOpen={openShelfBook} onSave={onSave} />
        ))}
      </ScrollView>
    </View>
  );
}

/** The line under the title: the greeting, then whose books these are ("Uganda CBC, Senior 3"). */
export function headingLine(crumbs: readonly string[], firstName?: string): string {
  const greeting = firstName ? `Find your next read, ${firstName}.` : 'Find your next read.';
  const where = crumbs.slice(1).filter(Boolean);
  return where.length > 0 ? `${greeting} Books for ${where.join(', ')}.` : greeting;
}

export function LibraryPage({ hub, start, crumbs, firstName, onSave, study = [], onStudyOpened }: LibraryPageProps) {
  const s = useShelf(hub, start);
  const { wide } = useShell();
  const window = useContentWidth();
  const pad = wide ? PAGE_GUTTER : PAGE_GUTTER_PHONE;
  const inner = Math.max(CARD_MIN_WIDTH, Math.min(window, PAGE_MAX_WIDTH) - pad * 2);
  // The filters take a column at the left of the books when two cards still fit beside it (Edwin, 25 Dec 2026).
  const column = wide && inner >= FILTER_COLUMN + COLUMN_GAP + CARD_MIN_WIDTH * 2 + GRID_GAP;
  const booksWidth = column ? inner - FILTER_COLUMN - COLUMN_GAP : inner;
  const [sort, setSort] = useState<SortKey>('recommended');
  const [page, setPage] = useState(1);
  const [savedOnly, setSavedOnly] = useState(false);
  const [filters, setFilters] = useState(false);
  const scroll = useRef<ComponentRef<typeof PageScroll>>(null);
  const exploreY = useRef(0);

  const progress = useMemo(() => new Map(hub.continue.map((c) => [c.id, c.progress])), [hub.continue]);
  const shown = useMemo(() => sortBooks(savedOnly ? s.results.filter((b) => b.saved) : s.results, sort, hub.recommended), [s.results, savedOnly, sort, hub.recommended]);
  const paged = paginate(shown, page, pageSizeFor(booksWidth));
  const toExplore = () => scroll.current?.scrollTo({ y: exploreY.current, animated: !prefersReducedMotion() });
  const turn = (p: number) => {
    setPage(p);
    toExplore();
  };
  // Any change of filter starts the results from their first page.
  const first = <T,>(fn: (v: T) => void) => (v: T) => {
    setPage(1);
    fn(v);
  };
  const shelf = {
    ...s,
    setLevel: first(s.setLevel),
    chooseSubject: first(s.chooseSubject),
    chooseTopic: first(s.chooseTopic),
    chooseType: first(s.chooseType),
    setQuery: first(s.setQuery),
    toggleType: first(s.toggleType),
    toggleLanguage: first(s.toggleLanguage),
    togglePublisher: first(s.togglePublisher),
    allTypes: () => {
      setPage(1);
      s.allTypes();
    },
    reset: () => {
      setPage(1);
      s.reset();
    },
  };
  const clear = () => {
    setPage(1);
    setSavedOnly(false);
    s.reset();
  };

  return (
    <PageScroll ref={scroll} style={styles.bg} keyboardShouldPersistTaps="handled">
      <View style={[styles.page, { paddingHorizontal: pad, paddingTop: wide ? PAGE_TOP : TOP_PHONE }]}>
        <PageHead title={crumbs[0] ?? 'Digital Library'} subtitle={headingLine(crumbs, firstName)} phone={!wide} />
        <ContinueReading
          started={hub.continue}
          byId={s.byId}
          width={inner}
          wide={wide && inner >= CARD_MIN_WIDTH * 3 + GRID_GAP * 2}
          onOpen={openShelfBook}
          tools={
            <ReadingTools
              hub={hub}
              onMyBooks={() => {
                setPage(1);
                setSavedOnly(true);
                toExplore();
              }}
            />
          }
        />
        <Recommendations cards={study} width={inner} wide={wide} byId={s.byId} onOpenBook={openBook} onOpened={onStudyOpened} onSave={onSave} />
        <TeacherPicks books={s.pick(hub.teacherPicks)} onSave={onSave} />
        <View
          onLayout={(e) => {
            exploreY.current = e.nativeEvent.layout.y;
          }}>
          <ExploreBooks
            hub={hub}
            s={shelf}
            paged={paged}
            sort={sort}
            onSort={first(setSort)}
            onPage={turn}
            savedOnly={savedOnly}
            onSavedOnly={first(setSavedOnly)}
            onClear={clear}
            onMoreFilters={column ? undefined : () => setFilters(true)}
            column={column ? <FilterColumn hub={hub} s={shelf} /> : undefined}
            width={booksWidth}
            wide={wide}
            progressOf={(id) => progress.get(id)}
            onOpen={openShelfBook}
            onSave={onSave}
          />
        </View>
      </View>
      <FilterSheet hub={hub} s={shelf} open={filters && !column} onClose={() => setFilters(false)} showing={shown.length} />
    </PageScroll>
  );
}

const styles = StyleSheet.create({
  bg: { backgroundColor: Maple.canvas },
  page: { width: '100%', maxWidth: PAGE_MAX_WIDTH, alignSelf: 'center', gap: 28, paddingBottom: 110 },
  section: { gap: 14 },
  note: { ...TypeScale.meta, color: Maple.secondary },
  tools: { flexDirection: 'row' },
  toolsButton: { height: 36, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 4 },
  toolsText: { ...TypeScale.label, fontWeight: '600', color: Maple.navy },
  pickRow: { gap: GRID_GAP },
});
