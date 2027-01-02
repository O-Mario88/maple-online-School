/**
 * The learner's Digital Library (Edwin's audit, 23 Dec 2026): the Accounting page's heading, which Edwin made every
 * page's standard the same day, the reader's tools, Continue reading and what to study next, then the books in the
 * bookshop layout Edwin chose on 25 Dec 2026, without its prices: grouped lists in a left column (his shelves,
 * collections, subjects and their topics, classes, formats) beside tabs and wide cards. It lays out on the width it
 * has, with no fixed reference canvas; on a phone the left column opens from Subjects and filters.
 */
import { router } from 'expo-router';
import { type ComponentRef, type ReactNode, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { PageScroll } from '@/components/shell/PageScroll';
import { useContentWidth, useShell } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { PickMenu } from '@/features/command/users-growth/PickMenu';
import { PageHead } from '@/features/school/kit/AdminKit';
import { PAGE_GUTTER, PAGE_GUTTER_PHONE, PAGE_MAX_WIDTH, PAGE_TOP } from '@/lib/layout';
import { type CatalogueTab, tabOrder } from '@/lib/library/catalogue';
import { paginate } from '@/lib/library/explore';
import type { ShelfBook } from '@/lib/library/hub';
import { filterBooks } from '@/lib/library/shelf';
import type { StudyCard } from '@/lib/library/recommend';
import { prefersReducedMotion } from '@/lib/motion';

import { type Hub, useShelf } from '../useShelf';
import { ALL_BOOKS, BROWSE_COLUMN, BrowseColumn, SHELF_NAMES, type Shelves, type ShelfView } from './BrowseColumn';
import { Catalogue, COLUMN_GAP, GRID_GAP, pageSizeFor } from './Catalogue';
import { type CollectionsApi, SaveToBox } from './Collections';
import { ContinueReading } from './ContinueReading';
import { FilterSheet } from './FilterSheet';
import { LibrarySearch } from './LibrarySearch';
import { Recommendations } from './Recommendations';
import { CARD_MIN_WIDTH, type CardLayout } from './ResourceCard';

/** A phone page's space above its title; wider screens use the Accounting page's PAGE_TOP. */
const TOP_PHONE = 16;

export const openBook = (id: string) => router.push({ pathname: '/learn/library/[id]', params: { id } });
const openShelfBook = (b: ShelfBook) => openBook(b.id);

export type { CollectionsApi } from './Collections';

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
  /** The learner's study collections; none draws no section. */
  collections?: CollectionsApi;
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

/** Practice papers for the learner's own classes (every class's for anyone without one), newest first. */
export function examPapers(hub: Hub): ShelfBook[] {
  const own = hub.ownLevels;
  return hub.books
    .filter((b) => b.type === 'Practice Papers' && (own.length === 0 || own.includes(b.level)))
    .sort((a, b) => (b.added ?? 0) - (a.added ?? 0));
}

/** The line under the title: the greeting, then whose books these are ("Uganda CBC, Senior 3"). */
export function headingLine(crumbs: readonly string[], firstName?: string): string {
  const greeting = firstName ? `Find your next read, ${firstName}.` : 'Find your next read.';
  const where = crumbs.slice(1).filter(Boolean);
  return where.length > 0 ? `${greeting} Books for ${where.join(', ')}.` : greeting;
}

/** How many of the most read books carry the ribbon. */
const MOST_READ_RIBBONS = 3;

export function LibraryPage({ hub, start, crumbs, firstName, onSave, study = [], onStudyOpened, collections: kept }: LibraryPageProps) {
  const s = useShelf(hub, start);
  // A collection counts and shows only the books the learner can still see in the library.
  const collections = useMemo(() => {
    if (!kept) return undefined;
    const seen = new Set(hub.books.map((b) => b.id));
    return { ...kept, list: kept.list.map((c) => ({ ...c, items: c.items.filter((id) => seen.has(id)) })) };
  }, [kept, hub.books]);
  const { wide } = useShell();
  const window = useContentWidth();
  const pad = wide ? PAGE_GUTTER : PAGE_GUTTER_PHONE;
  const inner = Math.max(CARD_MIN_WIDTH, Math.min(window, PAGE_MAX_WIDTH) - pad * 2);
  // The subjects and filters take a column at the left of the books when a card still fits beside it (Edwin, 25 Dec).
  const column = wide && inner >= BROWSE_COLUMN + COLUMN_GAP + CARD_MIN_WIDTH;
  const booksWidth = column ? inner - BROWSE_COLUMN - COLUMN_GAP : inner;
  const [tab, setTab] = useState<CatalogueTab>('for-you');
  const [layout, setLayout] = useState<CardLayout>('grid');
  const [view, setView] = useState<ShelfView>(ALL_BOOKS);
  const [page, setPage] = useState(1);
  const [browsing, setBrowsing] = useState(false);
  const [saving, setSaving] = useState<string>();
  const scroll = useRef<ComponentRef<typeof PageScroll>>(null);
  const booksY = useRef(0);

  const shelves: Shelves = {
    saved: hub.books.filter((b) => b.saved),
    teacher: s.pick(hub.teacherPicks),
    exams: examPapers(hub),
    finished: s.pick(hub.completed.map((c) => c.id)),
  };
  const opened = view.kind === 'collection' ? collections?.list.find((c) => c.id === view.id) : undefined;
  // A shelf keeps all of its books whatever class is chosen; the other filters and the search still narrow it.
  const onShelf = (books: readonly ShelfBook[]) =>
    filterBooks(books, { subject: s.subject, topic: s.topic, query: s.query, types: s.types, languages: s.languages, publishers: s.publishers });
  const base = view.kind === 'all' ? s.results : onShelf(view.kind === 'collection' ? hub.books.filter((b) => opened?.items.includes(b.id)) : shelves[view.kind]);
  // Books in Continue reading sit above, so For You leaves them out; a narrowed list keeps them, to match its counts.
  const narrowed = view.kind !== 'all' || s.searching;
  const reading = hub.continue.map((c) => c.id);
  const shown = tabOrder(base, tab, { started: reading, reading: narrowed ? [] : reading, teacherPicks: hub.teacherPicks, recommended: hub.recommended });
  const allApproved = shown.length > 0 && shown.every((b) => b.approved);
  const progress = new Map(hub.continue.map((c) => [c.id, c.progress]));
  const mostRead = hub.popular.slice(0, MOST_READ_RIBBONS);
  const ribbonOf = (id: string) => (hub.teacherPicks.includes(id) ? 'Teacher’s pick' : mostRead.includes(id) ? 'Most read' : undefined);
  const inCollection = new Set(collections?.list.flatMap((c) => c.items) ?? []);
  // With collections, a book's heart asks where to keep it; without, it adds to My Books at once.
  const choosesWhere = (collections?.list.length ?? 0) > 0;
  const keep = choosesWhere ? (b: ShelfBook) => setSaving(b.id) : onSave;
  const savingBook = saving ? s.byId(saving) : undefined;
  const paged = paginate(shown, page, pageSizeFor(booksWidth, layout));
  const toBooks = () => scroll.current?.scrollTo({ y: booksY.current, animated: !prefersReducedMotion() });
  const turn = (p: number) => {
    setPage(p);
    toBooks();
  };
  // Any change of shelf, tab or filter starts the results from their first page.
  const first = <T,>(fn: (v: T) => void) => (v: T) => {
    setPage(1);
    fn(v);
  };
  const shelf = {
    ...s,
    setLevel: first(s.setLevel),
    setSubject: first(s.setSubject),
    setTopic: first(s.setTopic),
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
  const chooseView = first(setView);
  const clear = () => {
    setPage(1);
    setView(ALL_BOOKS);
    s.reset();
  };
  const shelfChip = view.kind === 'all' ? undefined : { label: view.kind === 'collection' ? (opened?.name ?? 'Collection') : SHELF_NAMES[view.kind], remove: () => chooseView(ALL_BOOKS) };
  // Beside the left column on a laptop, as the shelf's first row; above the books on a phone.
  const recommended = (width: number) => (
    <Recommendations cards={study} width={width} wide={wide} byId={s.byId} onOpenBook={openBook} onOpened={onStudyOpened} onSave={onSave} />
  );
  const browse = (search?: ReactNode) => (
    <BrowseColumn hub={hub} s={shelf} view={view} onView={chooseView} shelves={shelves} collections={collections} search={search} />
  );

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
                chooseView({ kind: 'saved' });
                toBooks();
              }}
            />
          }
        />
        {column ? null : recommended(inner)}
        <View
          style={column ? styles.withColumn : undefined}
          onLayout={(e) => {
            booksY.current = e.nativeEvent.layout.y;
          }}>
          {column ? (
            <View style={styles.column} role="group" accessibilityLabel="Browse the library">
              {browse(<LibrarySearch query={s.query} onQuery={shelf.setQuery} fill={false} />)}
            </View>
          ) : null}
          <View style={column ? styles.books : undefined}>
            {column ? recommended(booksWidth) : null}
            <Catalogue
              s={shelf}
              paged={paged}
              tab={tab}
              onTab={first(setTab)}
              layout={layout}
              onLayout={first(setLayout)}
              onPage={turn}
              shelf={shelfChip}
              onClear={clear}
              onBrowse={column ? undefined : () => setBrowsing(true)}
              width={booksWidth}
              progressOf={(id) => progress.get(id)}
              ribbonOf={ribbonOf}
              onOpen={openShelfBook}
              onSave={keep}
              choosesWhere={choosesWhere}
              collected={(id) => inCollection.has(id)}
              allApproved={allApproved}
            />
          </View>
        </View>
      </View>
      <FilterSheet hub={hub} s={shelf} open={browsing && !column} onClose={() => setBrowsing(false)} showing={shown.length}>
        {browse()}
      </FilterSheet>
      {savingBook && collections ? <SaveToBox book={savingBook} api={collections} onSave={onSave} onClose={() => setSaving(undefined)} /> : null}
    </PageScroll>
  );
}

const styles = StyleSheet.create({
  bg: { backgroundColor: Maple.canvas },
  page: { width: '100%', maxWidth: PAGE_MAX_WIDTH, alignSelf: 'center', gap: 28, paddingBottom: 110 },
  withColumn: { flexDirection: 'row', alignItems: 'flex-start', gap: COLUMN_GAP },
  books: { flex: 1, minWidth: 0, gap: 28 },
  column: { width: BROWSE_COLUMN, padding: Space.md, paddingTop: Space.md, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  tools: { flexDirection: 'row' },
  toolsButton: { height: 36, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 4 },
  toolsText: { ...TypeScale.label, fontWeight: '600', color: Maple.navy },
});
