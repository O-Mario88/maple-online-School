/**
 * The learner's Digital Library (Edwin's audit, 23 Dec 2026): the Accounting page's heading, which Edwin made every
 * page's standard the same day, the reader's tools, Continue reading first, what their teachers set, then Explore books. It lays out on the width it has, with no fixed
 * reference canvas, so nothing overlaps or breaks at any width; cards keep a minimum width and the grid drops a
 * column instead of squeezing them.
 */
import { router } from 'expo-router';
import { type ComponentRef, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { PageScroll } from '@/components/shell/PageScroll';
import { useContentWidth, useShell } from '@/components/ui';
import { ControlHeight, Maple, TypeScale } from '@/constants/maple';
import { PickMenu } from '@/features/command/users-growth/PickMenu';
import { PageHead } from '@/features/school/kit/AdminKit';
import { PAGE_GUTTER, PAGE_GUTTER_PHONE, PAGE_MAX_WIDTH, PAGE_TOP } from '@/lib/layout';
import { paginate, sortBooks, type SortKey } from '@/lib/library/explore';
import type { ShelfBook } from '@/lib/library/hub';
import type { SkillsSummary } from '@/lib/library/readiness';
import type { StudyCard } from '@/lib/library/recommend';
import { prefersReducedMotion } from '@/lib/motion';

import { type Hub, useShelf } from '../useShelf';
import { type CollectionsApi, SaveToBox, StudyCollections } from './Collections';
import { ContinueReading, SectionHead } from './ContinueReading';
import { COLUMN_GAP, ExploreBooks, GRID_GAP, pageSizeFor } from './ExploreBooks';
import { FILTER_COLUMN, FilterColumn, FilterSheet } from './FilterSheet';
import { Recommendations } from './Recommendations';
import { CARD_MIN_WIDTH, ResourceCard } from './ResourceCard';
import { SkillReadiness } from './SkillReadiness';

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
  /** The learner's Skill Tree and exam readiness; none draws no section. */
  skills?: SkillsSummary;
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

/** The most books a shelf row shows. */
const SHELF_MAX = 10;

interface ShelfProps {
  title: string;
  note: string;
  books: readonly ShelfBook[];
  onSave?: (b: ShelfBook) => void;
  choosesWhere?: boolean;
  collected?: (id: string) => boolean;
  /** A link at the end of the head, such as every past paper. */
  more?: { label: string; href: string };
}

/** A row of books under a heading; none draws nothing. */
function Shelf({ title, note, books, onSave, choosesWhere, collected, more }: ShelfProps) {
  if (books.length === 0) return null;
  return (
    <View style={styles.section}>
      <SectionHead title={title}>
        <Text style={styles.note}>{note}</Text>
        {more ? (
          <Pressable onPress={() => router.push(more.href as never)} accessibilityRole="link" accessibilityLabel={more.label} style={styles.more}>
            <Text style={styles.moreText}>{more.label}</Text>
            <Icon name="arrowRight" size={14} color={Maple.navy} />
          </Pressable>
        ) : null}
      </SectionHead>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pickRow}>
        {books.slice(0, SHELF_MAX).map((b) => (
          <ResourceCard key={b.id} b={b} width={CARD_MIN_WIDTH + 24} onOpen={openShelfBook} onSave={onSave} choosesWhere={choosesWhere} collected={collected?.(b.id)} />
        ))}
      </ScrollView>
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

export function LibraryPage({ hub, start, crumbs, firstName, onSave, study = [], onStudyOpened, collections: kept, skills }: LibraryPageProps) {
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
  // The filters take a column at the left of the books when two cards still fit beside it (Edwin, 25 Dec 2026).
  const column = wide && inner >= FILTER_COLUMN + COLUMN_GAP + CARD_MIN_WIDTH * 2 + GRID_GAP;
  const booksWidth = column ? inner - FILTER_COLUMN - COLUMN_GAP : inner;
  const [sort, setSort] = useState<SortKey>('recommended');
  const [page, setPage] = useState(1);
  const [savedOnly, setSavedOnly] = useState(false);
  const [filters, setFilters] = useState(false);
  const [openCollection, setOpenCollection] = useState<number>();
  const [saving, setSaving] = useState<string>();
  const scroll = useRef<ComponentRef<typeof PageScroll>>(null);
  const exploreY = useRef(0);

  const progress = useMemo(() => new Map(hub.continue.map((c) => [c.id, c.progress])), [hub.continue]);
  const opened = collections?.list.find((c) => c.id === openCollection);
  const shown = useMemo(() => {
    // An open collection shows every book in it, whatever class or subject the shelf is set to.
    const base = opened ? hub.books.filter((b) => opened.items.includes(b.id)) : s.results;
    return sortBooks(savedOnly ? base.filter((b) => b.saved) : base, sort, hub.recommended);
  }, [s.results, hub.books, savedOnly, opened, sort, hub.recommended]);
  const inCollection = useMemo(() => new Set(collections?.list.flatMap((c) => c.items) ?? []), [collections?.list]);
  // With collections, a book's save button asks where to keep it; without, it adds to My Books at once.
  const choosesWhere = (collections?.list.length ?? 0) > 0;
  const keep = choosesWhere ? (b: ShelfBook) => setSaving(b.id) : onSave;
  const collected = (id: string) => inCollection.has(id);
  const savingBook = saving ? s.byId(saving) : undefined;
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
  const findSubject = (name: string) => {
    const subject = hub.subjects.find((x) => x.name.trim().toLowerCase() === name.trim().toLowerCase());
    if (!subject) return;
    shelf.chooseSubject(subject.name);
    toExplore();
  };
  const clear = () => {
    setPage(1);
    setSavedOnly(false);
    setOpenCollection(undefined);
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
        <Shelf title="Set by your teachers" note="Reading your teachers chose for your classes" books={s.pick(hub.teacherPicks)} onSave={keep} choosesWhere={choosesWhere} collected={collected} />
        <Shelf
          title="Prepare for your exams"
          note="Past papers and practice for your class"
          books={examPapers(hub)}
          onSave={keep}
          choosesWhere={choosesWhere}
          collected={collected}
          more={{ label: 'All past papers', href: '/learn/past-papers' }}
        />
        {skills ? <SkillReadiness skills={skills} width={inner} onFind={findSubject} /> : null}
        <Shelf title="Read again" note="Books you finished, to review and remember" books={s.pick(hub.completed.map((c) => c.id))} onSave={keep} choosesWhere={choosesWhere} collected={collected} />
        {collections ? (
          <StudyCollections
            api={collections}
            open={openCollection}
            onOpen={(id) => {
              setPage(1);
              setOpenCollection(id);
              toExplore();
            }}
          />
        ) : null}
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
            onSave={keep}
            choosesWhere={choosesWhere}
            collected={collected}
            collection={opened ? { label: opened.name, remove: () => setOpenCollection(undefined) } : undefined}
          />
        </View>
      </View>
      <FilterSheet hub={hub} s={shelf} open={filters && !column} onClose={() => setFilters(false)} showing={shown.length} />
      {savingBook && collections ? <SaveToBox book={savingBook} api={collections} onSave={onSave} onClose={() => setSaving(undefined)} /> : null}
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
  more: { minHeight: ControlHeight.touch, flexDirection: 'row', alignItems: 'center', gap: 6 },
  moreText: { ...TypeScale.label, fontWeight: '600', color: Maple.navy },
});
