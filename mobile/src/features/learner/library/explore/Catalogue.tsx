/**
 * The library's books in the bookshop layout Edwin chose on 25 Dec 2026: tabs across the top (For You, New Releases,
 * Most Read, Top Rated) with the count and a grid or list switch on the right, the chosen shelf and filters as chips
 * with Clear filters, wide cards in as many columns as the width holds (two on a laptop) or one list, and page buttons.
 * On a phone the search and Subjects and filters sit above the tabs; on a laptop they are in the left column.
 */
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { FILTER_COLUMN_GAP } from '@/components/ui/filter-column';
import { PageNumbers } from '@/components/ui/page-numbers';
import { ControlHeight, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { CATALOGUE_TABS, type CatalogueTab } from '@/lib/library/catalogue';
import { gridColumns, type Paged } from '@/lib/library/explore';
import type { ShelfBook } from '@/lib/library/hub';

import type { ShelfState } from '../useShelf';
import { LibrarySearch } from './LibrarySearch';
import { CARD_MIN_WIDTH, type CardLayout, ResourceCard } from './ResourceCard';

export const GRID_GAP = 16;
/** The space between the left column and the books. */
export const COLUMN_GAP = FILTER_COLUMN_GAP;
/** The most columns, even on the widest screens: three books to a row on a laptop, as Edwin asked (30 Dec 2026). */
const MAX_COLUMNS = 3;
/** Rows of cards on a page. */
const ROWS_PER_PAGE = 4;
const ONE_COLUMN_PAGE = 10;

/** How many cards a page shows at a width, as a grid or a list. */
export function pageSizeFor(width: number, layout: CardLayout = 'grid'): number {
  const cols = layout === 'list' ? 1 : gridColumns(width, CARD_MIN_WIDTH, GRID_GAP, MAX_COLUMNS);
  return cols === 1 ? ONE_COLUMN_PAGE : cols * ROWS_PER_PAGE;
}

interface CatalogueProps {
  s: ShelfState;
  paged: Paged<ShelfBook>;
  tab: CatalogueTab;
  onTab: (t: CatalogueTab) => void;
  layout: CardLayout;
  onLayout: (l: CardLayout) => void;
  onPage: (p: number) => void;
  /** The shelf the books come from (My Books, a collection), as a chip that goes back to every book. */
  shelf?: { label: string; remove: () => void };
  onClear: () => void;
  /** Opens the left column's lists on a phone; none on a laptop, where the column is beside the books. */
  onBrowse?: () => void;
  width: number;
  progressOf: (id: string) => number | undefined;
  /** The word on a book's cover: "Teacher’s pick" or "Most read". */
  ribbonOf: (id: string) => string | undefined;
  onOpen: (b: ShelfBook) => void;
  onSave?: (b: ShelfBook) => void;
  /** The heart opens the box choosing My Books or a collection. */
  choosesWhere?: boolean;
  /** Whether a book is in one of the learner's collections. */
  collected?: (id: string) => boolean;
  /** Every book on the shelf is approved: one note says so, and the cards carry no mark that tells them apart. */
  allApproved?: boolean;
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

/** The orders across the top of the cards; the teacher's library has its own in the same row. */
export function CatalogueTabs<T extends string>({ tabs, tab, onTab }: { tabs: readonly { key: T; label: string }[]; tab: T; onTab: (t: T) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabsScroll} contentContainerStyle={styles.tabs} role="tablist">
      {tabs.map((t) => {
        const on = t.key === tab;
        return (
          <Pressable key={t.key} onPress={() => onTab(t.key)} style={[styles.tab, on && styles.tabOn]} accessibilityRole="tab" accessibilityLabel={t.label} accessibilityState={{ selected: on }}>
            <Text style={[styles.tabText, on && styles.tabTextOn]}>{t.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function LayoutSwitch({ layout, onLayout }: { layout: CardLayout; onLayout: (l: CardLayout) => void }) {
  const choice = (l: CardLayout, icon: 'grid' | 'list', label: string) => (
    <Pressable onPress={() => onLayout(l)} style={[styles.switch, layout === l && styles.switchOn]} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: layout === l }}>
      <Icon name={icon} size={16} color={layout === l ? Maple.white : Maple.navy} />
    </Pressable>
  );
  return (
    <View style={styles.switches}>
      {choice('grid', 'grid', 'Show as a grid')}
      {choice('list', 'list', 'Show as a list')}
    </View>
  );
}

export function Catalogue(p: CatalogueProps) {
  const { s, paged, width, layout } = p;
  const cols = layout === 'list' ? 1 : gridColumns(width, CARD_MIN_WIDTH, GRID_GAP, MAX_COLUMNS);
  const cardWidth = Math.floor((width - GRID_GAP * (cols - 1)) / cols);
  const chips = [
    p.shelf ?? null,
    s.query.trim() ? { label: `“${s.query.trim()}”`, remove: () => s.setQuery('') } : null,
    s.level !== s.defaultLevel ? { label: s.level || 'All classes', remove: () => s.setLevel(s.defaultLevel) } : null,
    s.subject ? { label: s.subject, remove: () => s.chooseSubject(undefined) } : null,
    s.topic ? { label: s.topic, remove: () => s.chooseTopic(undefined) } : null,
    ...s.types.map((t) => ({ label: t, remove: () => s.toggleType(t) })),
    ...s.publishers.map((x) => ({ label: x, remove: () => s.togglePublisher(x) })),
  ].filter((c): c is { label: string; remove: () => void } => c !== null);
  const count = paged.total === 0 ? 'No books' : `${paged.from}–${paged.to} of ${paged.total.toLocaleString('en-US')} ${paged.total === 1 ? 'book' : 'books'}`;
  return (
    <View style={styles.books}>
      {p.onBrowse ? (
        <View style={styles.phoneTools}>
          <LibrarySearch query={s.query} onQuery={s.setQuery} />
          <Pressable onPress={p.onBrowse} style={styles.browse} accessibilityRole="button" accessibilityLabel="Subjects and filters">
            <Icon name="sliders" size={15} color={Maple.navy} />
            <Text style={styles.browseText}>Subjects and filters</Text>
          </Pressable>
        </View>
      ) : null}
      <View style={styles.head}>
        <CatalogueTabs tabs={CATALOGUE_TABS} tab={p.tab} onTab={p.onTab} />
        <View style={styles.headRight}>
          {p.allApproved ? (
            <View style={styles.approved} accessible accessibilityLabel="Every book here is academically approved: a reviewer checked it against the curriculum">
              <Icon name="check" size={13} color={Maple.successText} />
              <Text style={styles.approvedText}>All approved</Text>
            </View>
          ) : null}
          <Text style={styles.count}>{count}</Text>
          <LayoutSwitch layout={layout} onLayout={p.onLayout} />
        </View>
      </View>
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
          <Text style={styles.emptyText}>Try another subject, class or shelf, or clear the filters.</Text>
        </View>
      ) : (
        <View style={styles.grid}>
          {paged.items.map((b) => (
            <ResourceCard
              key={b.id}
              b={b}
              width={cardWidth}
              layout={layout}
              progress={p.progressOf(b.id)}
              ribbon={p.ribbonOf(b.id)}
              onOpen={p.onOpen}
              onSave={p.onSave}
              choosesWhere={p.choosesWhere}
              collected={p.collected?.(b.id)}
              markApproved={!p.allApproved}
            />
          ))}
        </View>
      )}
      <PageNumbers page={paged.page} pages={paged.pages} onPage={p.onPage} label="Pages of books" />
    </View>
  );
}

const styles = StyleSheet.create({
  books: { flex: 1, minWidth: 0, gap: Space.md },
  phoneTools: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
  browse: { height: ControlHeight.touch, flexGrow: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 14, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  browseText: { ...TypeScale.label, fontWeight: '600', color: Maple.navy },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', columnGap: Space.md, rowGap: Space.xs, borderBottomWidth: 1, borderBottomColor: Maple.border },
  tabsScroll: { flexGrow: 0, flexShrink: 1 },
  tabs: { gap: Space.lg },
  tab: { minHeight: ControlHeight.touch, justifyContent: 'center', borderBottomWidth: 3, borderBottomColor: 'transparent', marginBottom: -1 },
  tabOn: { borderBottomColor: Maple.navy },
  tabText: { ...TypeScale.label, fontWeight: '600', color: Maple.secondary },
  tabTextOn: { fontWeight: '700', color: Maple.navy },
  headRight: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingBottom: 6, marginLeft: 'auto' },
  approved: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  approvedText: { ...TypeScale.meta, fontWeight: '600', color: Maple.successText },
  count: { ...TypeScale.meta, color: Maple.secondary, fontVariant: ['tabular-nums'] },
  switches: { flexDirection: 'row', gap: 4 },
  switch: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  switchOn: { borderColor: Maple.navy, backgroundColor: Maple.navy },
  chips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  chip: { maxWidth: 260, height: 32, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, borderRadius: 8, backgroundColor: Maple.blueSelected },
  chipText: { ...TypeScale.meta, flexShrink: 1, fontWeight: '600', color: Maple.navy },
  clear: { ...TypeScale.meta, fontWeight: '600', color: Maple.blue, textDecorationLine: 'underline' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GRID_GAP },
  empty: { alignItems: 'center', gap: 6, paddingVertical: 40, borderRadius: Radii.panel, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  emptyTitle: { ...TypeScale.cardTitle, color: Maple.navy },
  emptyText: { ...TypeScale.bodySecondary, color: Maple.secondary, textAlign: 'center' },
});
