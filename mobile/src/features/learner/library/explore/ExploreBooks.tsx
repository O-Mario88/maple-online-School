/**
 * Explore books: the count, one toolbar with the search and the selects (class, subject, topic, format, order), the
 * chosen filters as chips with Clear filters, a grid whose columns follow the width it has, and page buttons. The
 * occasional filters sit in a column at its left when there is room, or open from More filters when there is not.
 */
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { ControlHeight, Maple, Radii, TypeScale } from '@/constants/maple';
import { classChoices, gridColumns, pageNumbers, type Paged, SORTS, type SortKey } from '@/lib/library/explore';
import type { ShelfBook } from '@/lib/library/hub';

import type { Hub, ShelfState } from '../useShelf';
import { ALL_CLASSES } from '../useShelf';
import { SectionHead } from './ContinueReading';
import { Picker } from './Picker';
import { LibrarySearch } from './LibrarySearch';
import { CARD_MIN_WIDTH, ResourceCard } from './ResourceCard';

export const GRID_GAP = 16;
/** The space between the filter column and the books. */
export const COLUMN_GAP = 24;
/** The most columns, even on the widest screens: five well-made cards beat six squeezed ones. */
const MAX_COLUMNS = 5;
/** Rows of cards on a page. */
const ROWS_PER_PAGE = 3;
const PHONE_PAGE = 10;
const ALL = '';

/** How many cards a page shows at a width. */
export function pageSizeFor(width: number): number {
  const cols = gridColumns(width, CARD_MIN_WIDTH, GRID_GAP, MAX_COLUMNS);
  return cols === 1 ? PHONE_PAGE : cols * ROWS_PER_PAGE;
}

interface ExploreBooksProps {
  hub: Hub;
  s: ShelfState;
  paged: Paged<ShelfBook>;
  sort: SortKey;
  onSort: (k: SortKey) => void;
  onPage: (p: number) => void;
  savedOnly: boolean;
  onSavedOnly: (on: boolean) => void;
  onClear: () => void;
  /** Opens the filters when they have no column. */
  onMoreFilters?: () => void;
  /** The filter column, drawn at the left of the books when there is room for it. */
  column?: ReactNode;
  /** The width of the books, beside the column when there is one. */
  width: number;
  wide: boolean;
  progressOf: (id: string) => number | undefined;
  onOpen: (b: ShelfBook) => void;
  onSave?: (b: ShelfBook) => void;
  /** The save button opens the box choosing My Books or a collection. */
  choosesWhere?: boolean;
  /** Whether a book is in one of the learner's collections. */
  collected?: (id: string) => boolean;
  /** The collection the books are narrowed to, with its chip. */
  collection?: { label: string; remove: () => void };
}

function Chip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <Pressable onPress={onRemove} style={styles.chip} accessibilityRole="button" accessibilityLabel={`Remove the filter ${label}`}>
      <Text style={styles.chipText} numberOfLines={1}>
        {label}
      </Text>
      <Icon name="close" size={13} color={Maple.navy} />
    </Pressable>
  );
}

function Toolbar({ hub, s, sort, onSort, onMoreFilters, wide }: Pick<ExploreBooksProps, 'hub' | 's' | 'sort' | 'onSort' | 'onMoreFilters' | 'wide'>) {
  const classes = classChoices(hub.levels, hub.ownLevels);
  const classOptions = [{ key: ALL_CLASSES, label: 'All classes' }, ...classes.map((lv) => ({ key: lv, label: lv }))];
  const subjectOptions = [{ key: ALL, label: 'All subjects' }, ...hub.subjects.map((x) => ({ key: x.name, label: x.name }))];
  const topicOptions = [{ key: ALL, label: 'All topics' }, ...s.topics.map((t) => ({ key: t, label: t }))];
  const typeOptions = [{ key: ALL, label: 'All formats' }, ...hub.filters.types.map(([t]) => ({ key: t, label: t }))];
  const fill = !wide;
  return (
    <View style={styles.toolbar}>
      <LibrarySearch query={s.query} onQuery={s.setQuery} />
      <Picker label="Class" value={s.level} options={classOptions} onChange={s.setLevel} fill={fill} />
      <Picker label="Subject" value={s.subject ?? ALL} options={subjectOptions} onChange={(k) => s.chooseSubject(k || undefined)} fill={fill} />
      {s.subject && s.topics.length > 0 ? <Picker label="Topic" value={s.topic ?? ALL} options={topicOptions} onChange={(k) => s.chooseTopic(k || undefined)} fill={fill} /> : null}
      {typeOptions.length > 2 ? <Picker label="Format" value={s.types.length === 1 ? s.types[0] : ALL} options={typeOptions} onChange={(k) => s.chooseType(k || undefined)} fill={fill} /> : null}
      <Picker label="Order" value={sort} options={SORTS} onChange={(k) => onSort(k as SortKey)} fill={fill} />
      {onMoreFilters ? (
        <Pressable onPress={onMoreFilters} style={styles.more} accessibilityRole="button" accessibilityLabel="More filters: language and publisher">
          <Icon name="sliders" size={15} color={Maple.navy} />
          <Text style={styles.moreText}>More filters</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function Pages({ paged, onPage }: { paged: Paged<ShelfBook>; onPage: (p: number) => void }) {
  if (paged.pages <= 1) return null;
  const marks = pageNumbers(paged.page, paged.pages);
  return (
    <View style={styles.pages} role="navigation" accessibilityLabel="Pages of books">
      {paged.page > 1 ? (
        <Pressable onPress={() => onPage(paged.page - 1)} style={styles.pageWide} accessibilityRole="button" accessibilityLabel="Previous page">
          <Icon name="chevronLeft" size={14} color={Maple.navy} />
          <Text style={styles.pageText}>Previous</Text>
        </Pressable>
      ) : null}
      {marks.map((m, i) =>
        m === 'gap' ? (
          <Text key={`gap${i}`} style={styles.gap}>
            …
          </Text>
        ) : (
          <Pressable key={m} onPress={() => onPage(m)} style={[styles.page, m === paged.page && styles.pageOn]} accessibilityRole="button" accessibilityLabel={`Page ${m}`} accessibilityState={{ selected: m === paged.page }}>
            <Text style={[styles.pageText, m === paged.page && styles.pageTextOn]}>{m}</Text>
          </Pressable>
        ),
      )}
      {paged.page < paged.pages ? (
        <Pressable onPress={() => onPage(paged.page + 1)} style={styles.pageWide} accessibilityRole="button" accessibilityLabel="Next page">
          <Text style={styles.pageText}>Next</Text>
          <Icon name="arrowRight" size={14} color={Maple.navy} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function ExploreBooks(p: ExploreBooksProps) {
  const { s, paged, width } = p;
  const cols = gridColumns(width, CARD_MIN_WIDTH, GRID_GAP, MAX_COLUMNS);
  const cardWidth = Math.floor((width - GRID_GAP * (cols - 1)) / cols);
  const chips = [
    s.query.trim() ? { label: `“${s.query.trim()}”`, remove: () => s.setQuery('') } : null,
    p.savedOnly ? { label: 'My Books', remove: () => p.onSavedOnly(false) } : null,
    p.collection ?? null,
    s.level !== s.defaultLevel ? { label: s.level || 'All classes', remove: () => s.setLevel(s.defaultLevel) } : null,
    s.subject ? { label: s.subject, remove: () => s.chooseSubject(undefined) } : null,
    s.topic ? { label: s.topic, remove: () => s.chooseTopic(undefined) } : null,
    ...s.types.map((t) => ({ label: t, remove: () => s.toggleType(t) })),
    ...s.publishers.map((x) => ({ label: x, remove: () => s.togglePublisher(x) })),
  ].filter((c): c is { label: string; remove: () => void } => c !== null);
  const count = paged.total === 0 ? 'No books' : `${paged.from}–${paged.to} of ${paged.total.toLocaleString('en-US')} ${paged.total === 1 ? 'book' : 'books'}`;
  const books = (
    <View style={styles.books}>
      <Toolbar hub={p.hub} s={s} sort={p.sort} onSort={p.onSort} onMoreFilters={p.onMoreFilters} wide={p.wide} />
      {chips.length > 0 ? (
        <View style={styles.chips}>
          {chips.map((c) => (
            <Chip key={c.label} label={c.label} onRemove={c.remove} />
          ))}
          <Pressable onPress={p.onClear} accessibilityRole="button" hitSlop={6}>
            <Text style={styles.clear}>Clear filters</Text>
          </Pressable>
        </View>
      ) : null}
      {paged.total === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>No books match these filters</Text>
          <Text style={styles.emptyText}>Try another class, subject or format, or clear the filters.</Text>
        </View>
      ) : (
        <View style={styles.grid}>
          {paged.items.map((b) => (
            <ResourceCard key={b.id} b={b} width={cardWidth} progress={p.progressOf(b.id)} onOpen={p.onOpen} onSave={p.onSave} choosesWhere={p.choosesWhere} collected={p.collected?.(b.id)} />
          ))}
        </View>
      )}
      <Pages paged={paged} onPage={p.onPage} />
    </View>
  );
  return (
    <View style={styles.section}>
      <SectionHead title="Explore books">
        <Text style={styles.count}>{count}</Text>
      </SectionHead>
      {p.column ? (
        <View style={styles.withColumn}>
          {p.column}
          {books}
        </View>
      ) : (
        books
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 14 },
  withColumn: { flexDirection: 'row', alignItems: 'flex-start', gap: COLUMN_GAP },
  books: { flex: 1, minWidth: 0, gap: 14 },
  count: { ...TypeScale.meta, flex: 1, color: Maple.secondary },
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
  more: { height: ControlHeight.touch, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, borderRadius: 8, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  moreText: { ...TypeScale.label, fontWeight: '600', color: Maple.navy },
  chips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  chip: { maxWidth: 260, height: 32, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, borderRadius: 8, backgroundColor: Maple.blueSelected },
  chipText: { ...TypeScale.meta, flexShrink: 1, fontWeight: '600', color: Maple.navy },
  clear: { ...TypeScale.meta, fontWeight: '600', color: Maple.blue, textDecorationLine: 'underline' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GRID_GAP },
  empty: { alignItems: 'center', gap: 6, paddingVertical: 40, borderRadius: Radii.panel, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  emptyTitle: { ...TypeScale.cardTitle, color: Maple.navy },
  emptyText: { ...TypeScale.bodySecondary, color: Maple.secondary, textAlign: 'center' },
  pages: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 6 },
  page: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 8, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  pageOn: { borderColor: Maple.navy, backgroundColor: Maple.navy },
  pageWide: { height: 40, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, borderRadius: 8, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  pageText: { ...TypeScale.label, fontWeight: '600', color: Maple.navy, fontVariant: ['tabular-nums'] },
  pageTextOn: { color: Maple.white },
  gap: { ...TypeScale.label, color: Maple.secondary },
});
