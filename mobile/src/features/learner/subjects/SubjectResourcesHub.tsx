/**
 * Reference Image 2 — Subject Resources Hub:
 * The default central view whenever a learner selects a subject under My Class.
 * Shows All Terms, All Topics, All Resources by default, organized into curated sections
 * with compact category tiles, Term/Topic/Status filters, contextual search, sort,
 * Grid/List view modes, and type-specific primary actions for every resource.
 */
import { ScrollView, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { Badge, Button, EmptyState, ProgressBar, SearchField, Tap, Type } from '@/components/ui';
import { IconSize, Maple, Radii, Space } from '@/constants/maple';
import { API_URL } from '@/lib/api/client';
import type { IconName } from '@/lib/icons';
import { coverSource } from '@/lib/library/library';

import { levelLabel, type SubjectPage } from './subject-library';
import { LessonRow, RowList } from './SubjectParts';
import { openResource } from './subjects-api';
import {
  type CatalogItem,
  type CatalogSort,
  type CatalogStatusFilter,
  type CatalogViewMode,
  RESOURCE_CATEGORIES,
  type ResourceCategory,
  type TermGroup,
} from './subject-workspace';

interface SubjectResourcesHubProps {
  page: SubjectPage;
  wide: boolean;
  allItems: readonly CatalogItem[];
  filteredItems: readonly CatalogItem[];
  counts: Readonly<Record<ResourceCategory, number>>;
  category: ResourceCategory;
  termGroups: readonly TermGroup[];
  selectedTerm: 1 | 2 | 3 | null;
  selectedTopicId: number | null;
  selectedTopicName: string | null;
  query: string;
  statusFilter: CatalogStatusFilter;
  sort: CatalogSort;
  viewMode: CatalogViewMode;
  onCategoryChange: (cat: ResourceCategory) => void;
  onTermChange: (term: 1 | 2 | 3 | null) => void;
  onTopicChange: (topicId: number | null) => void;
  onQueryChange: (q: string) => void;
  onStatusChange: (status: CatalogStatusFilter) => void;
  onSortChange: (sort: CatalogSort) => void;
  onViewModeChange: (mode: CatalogViewMode) => void;
  onClearFilters: () => void;
  onOpenItem: (item: CatalogItem) => void;
}

const SORT_LABELS: Readonly<Record<CatalogSort, string>> = {
  relevant: 'Most relevant',
  title: 'Title (A–Z)',
  newest: 'Newest',
};
const SORT_ORDER: readonly CatalogSort[] = ['relevant', 'title', 'newest'];

const STATUS_LABELS: Readonly<Record<CatalogStatusFilter, string>> = {
  all: 'All status',
  in_progress: 'In progress',
  completed: 'Completed',
  not_started: 'Not started',
};
const STATUS_ORDER: readonly CatalogStatusFilter[] = ['all', 'in_progress', 'completed', 'not_started'];

export function SubjectResourcesHub({
  page,
  wide,
  allItems,
  filteredItems,
  counts,
  category,
  termGroups,
  selectedTerm,
  selectedTopicId,
  selectedTopicName,
  query,
  statusFilter,
  sort,
  viewMode,
  onCategoryChange,
  onTermChange,
  onTopicChange,
  onQueryChange,
  onStatusChange,
  onSortChange,
  onViewModeChange,
  onClearFilters,
  onOpenItem,
}: SubjectResourcesHubProps) {
  const hasFilter =
    category !== 'all' ||
    selectedTerm !== null ||
    selectedTopicId !== null ||
    query.trim() !== '' ||
    statusFilter !== 'all';

  const cycleTerm = () => {
    const terms = termGroups.map((g) => g.term);
    if (terms.length === 0) return;
    if (selectedTerm === null) {
      onTermChange(terms[0]);
      return;
    }
    const idx = terms.indexOf(selectedTerm);
    onTermChange(idx >= 0 && idx + 1 < terms.length ? terms[idx + 1] : null);
  };

  const cycleSort = () => {
    const idx = SORT_ORDER.indexOf(sort);
    onSortChange(SORT_ORDER[(idx + 1) % SORT_ORDER.length]);
  };

  const cycleStatus = () => {
    const idx = STATUS_ORDER.indexOf(statusFilter);
    onStatusChange(STATUS_ORDER[(idx + 1) % STATUS_ORDER.length]);
  };

  const scopeTitle = selectedTopicName
    ? `${selectedTopicName} (${filteredItems.length})`
    : selectedTerm
      ? `Term ${selectedTerm} Resources (${filteredItems.length})`
      : category === 'all'
        ? `All Subject Resources (${filteredItems.length})`
        : `${RESOURCE_CATEGORIES.find((c) => c.key === category)?.label ?? 'Resources'} (${filteredItems.length})`;

  const continueItems = allItems.filter((i) => !i.completed && i.progress !== null && i.progress > 0).slice(0, 4);

  const sectionDefs: readonly { key: Exclude<ResourceCategory, 'all'>; title: string; icon: IconName }[] = [
    { key: 'books', title: 'Digital Books & Textbooks', icon: 'book' },
    { key: 'notes', title: 'Class Notes', icon: 'notes' },
    { key: 'videos', title: 'Recorded Video Lessons', icon: 'play' },
    { key: 'papers', title: 'Past Papers & Revision', icon: 'doc' },
    { key: 'assignments', title: 'Upcoming Assignments', icon: 'clipboard' },
    { key: 'exercises', title: 'Exercises & Practice', icon: 'edit' },
    { key: 'projects', title: 'Projects & Activities of Integration', icon: 'target' },
    { key: 'other', title: 'Worksheets & Study Guides', icon: 'folder' },
  ];

  const topicNames = new Map(page.topics.map((t) => [t.id, t.name]));
  const topicFilteredLessons = selectedTopicId
    ? page.lessons.filter((l) => l.topic === selectedTopicId)
    : page.lessons;

  return (
    <View style={st.hub}>
      {/* Heading */}
      <View style={st.head}>
        <Type role="sectionTitle">Resources</Type>
        <Type role="bodySecondary">
          {`All learning materials for ${page.subject.name} ${levelLabel(page.subject.level.name)}, organized by type, term and topic.`}
        </Type>
      </View>

      {/* Compact Resource Category Tiles (Reference Image 2) */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityRole="tablist" accessibilityLabel="Kinds of resource" contentContainerStyle={st.catRow}>
        {RESOURCE_CATEGORIES.map((cat) => {
          const active = category === cat.key;
          const count = counts[cat.key];
          return (
            <Tap
              key={cat.key}
              role="tab"
              selected={active}
              label={`${cat.label}: ${count}`}
              onPress={() => onCategoryChange(cat.key)}
              style={[st.catTile, active && st.catTileOn]}
              hoverStyle={st.hoverSoft}>
              <View style={[st.catIcon, active && st.catIconOn]}>
                <Icon name={cat.icon} size={IconSize.inline} color={active ? Maple.white : Maple.blue} />
              </View>
              <Type role="meta" lines={1}>
                {cat.shortLabel}
              </Type>
              <Type role="cardTitle">{String(count)}</Type>
            </Tap>
          );
        })}
      </ScrollView>

      {/* Term, Topic, Status & Contextual Search Bar */}
      <View style={st.filterBar}>
        <View style={st.filterPills}>
          <Tap
            role="button"
            label={`Filter by term: ${selectedTerm ? `Term ${selectedTerm}` : 'All Terms'}`}
            onPress={cycleTerm}
            style={[st.pill, selectedTerm !== null && st.pillOn]}
            hoverStyle={st.hoverSoft}>
            <Icon name="calendar" size={IconSize.inline - 2} color={Maple.blue} />
            <Type role="meta">{selectedTerm ? `Term ${selectedTerm}` : 'All Terms'}</Type>
            <Icon name="chevronDown" size={IconSize.inline - 4} color={Maple.secondary} />
          </Tap>

          {selectedTopicName ? (
            <Tap
              role="button"
              label={`Selected topic: ${selectedTopicName}. Tap to show all topics`}
              onPress={() => onTopicChange(null)}
              style={[st.pill, st.pillOn]}
              hoverStyle={st.hoverSoft}>
              <Type role="meta" lines={1}>
                {selectedTopicName}
              </Type>
              <Icon name="close" size={IconSize.inline - 4} color={Maple.blueText} />
            </Tap>
          ) : (
            <View style={st.pill}>
              <Type role="meta">All Topics</Type>
            </View>
          )}

          <Tap
            role="button"
            label={`Filter status: ${STATUS_LABELS[statusFilter]}`}
            onPress={cycleStatus}
            style={[st.pill, statusFilter !== 'all' && st.pillOn]}
            hoverStyle={st.hoverSoft}>
            <Type role="meta">{STATUS_LABELS[statusFilter]}</Type>
            <Icon name="chevronDown" size={IconSize.inline - 4} color={Maple.secondary} />
          </Tap>

          {hasFilter ? (
            <Tap
              role="button"
              label="Clear filters"
              onPress={onClearFilters}
              style={st.clearBtn}
              hoverStyle={st.hoverSoft}>
              <Type role="meta">Clear filters</Type>
            </Tap>
          ) : null}
        </View>

        <View style={st.searchWrap}>
          <SearchField
            label={`Search resources in ${page.subject.name}`}
            placeholder={selectedTopicName ? `Search in ${selectedTopicName}…` : `Search ${page.subject.name} resources…`}
            value={query}
            onChangeText={onQueryChange}
          />
        </View>
      </View>

      {/* Results Header + Sort + Grid/List Toggle */}
      <View style={st.resultsBar}>
        <Type role="cardTitle" style={st.scope}>
          {scopeTitle}
        </Type>
        <Tap
          role="button"
          label={`Sort by: ${SORT_LABELS[sort]}`}
          onPress={cycleSort}
          style={st.pill}
          hoverStyle={st.hoverSoft}>
          <Type role="meta">{`Sort: ${SORT_LABELS[sort]}`}</Type>
          <Icon name="chevronDown" size={IconSize.inline - 4} color={Maple.secondary} />
        </Tap>
        <View style={st.viewSwitch}>
          <Tap
            role="button"
            selected={viewMode === 'grid'}
            label="Grid view"
            onPress={() => onViewModeChange('grid')}
            style={[st.viewBtn, viewMode === 'grid' && st.viewBtnOn]}>
            <Icon name="grid" size={IconSize.inline} color={viewMode === 'grid' ? Maple.white : Maple.secondary} />
          </Tap>
          <Tap
            role="button"
            selected={viewMode === 'list'}
            label="List view"
            onPress={() => onViewModeChange('list')}
            style={[st.viewBtn, viewMode === 'list' && st.viewBtnOn]}>
            <Icon name="list" size={IconSize.inline} color={viewMode === 'list' ? Maple.white : Maple.secondary} />
          </Tap>
        </View>
      </View>

      {/* Dedicated Recorded Video Lessons strip when Videos category is selected (preserves Video Lessons hub link & compatibility) */}
      {category === 'videos' && topicFilteredLessons.length > 0 ? (
        <View style={st.section}>
          <View style={st.sectionHead}>
            <View style={st.sectionTitleRow}>
              <Icon name="play" size={IconSize.inline} color={Maple.blue} />
              <Type role="cardTitle">{`Recorded Lessons (${topicFilteredLessons.length})`}</Type>
            </View>
            <Button
              label="Open Video Lessons"
              variant="secondary"
              size="compact"
              icon="video"
              onPress={() => openResource({ kind: 'videos', subject: page.subject.name })}
            />
          </View>
          <RowList>
            {topicFilteredLessons.map((l) => (
              <LessonRow
                key={l.id}
                lesson={l}
                topic={l.topic === null ? undefined : topicNames.get(l.topic)}
              />
            ))}
          </RowList>
        </View>
      ) : null}

      {/* Main Resource Catalogue */}
      {filteredItems.length === 0 ? (
        <EmptyState
          icon="book"
          title="No matching resources"
          body={
            hasFilter
              ? `No ${page.subject.name} resources match your current filters.`
              : `No resources have been published for ${page.subject.level.name} ${page.subject.name} yet.`
          }
          action={
            hasFilter ? (
              <Button label="Clear filters" variant="secondary" size="compact" onPress={onClearFilters} />
            ) : undefined
          }
        />
      ) : !hasFilter && viewMode === 'grid' ? (
        /* Default All Resources View: Balanced Curated Sections across All Terms & Topics */
        <View style={st.sectionsStack}>
          {continueItems.length > 0 ? (
            <View style={st.section}>
              <View style={st.sectionHead}>
                <View style={st.sectionTitleRow}>
                  <Icon name="clock" size={IconSize.inline} color={Maple.blue} />
                  <Type role="cardTitle">Continue Learning</Type>
                </View>
              </View>
              <CardGrid items={continueItems} wide={wide} onOpen={onOpenItem} />
            </View>
          ) : null}

          {sectionDefs.map((sec) => {
            const group = filteredItems.filter((i) => i.category === sec.key);
            if (group.length === 0) return null;
            return (
              <View key={sec.key} style={st.section}>
                <View style={st.sectionHead}>
                  <View style={st.sectionTitleRow}>
                    <Icon name={sec.icon} size={IconSize.inline} color={Maple.blue} />
                    <Type role="cardTitle" style={st.sectionTitle}>{`${sec.title} (${group.length})`}</Type>
                  </View>
                  <Tap
                    role="button"
                    label={`View all ${sec.title}`}
                    onPress={() => onCategoryChange(sec.key)}
                    style={st.viewAllLink}
                    hoverStyle={st.hoverSoft}>
                    <Type role="meta">View all</Type>
                    <Icon name="chevronRight" size={IconSize.inline - 2} color={Maple.blueText} />
                  </Tap>
                </View>
                <CardGrid items={group.slice(0, 4)} wide={wide} onOpen={onOpenItem} />
              </View>
            );
          })}
        </View>
      ) : viewMode === 'grid' ? (
        <CardGrid items={filteredItems} wide={wide} onOpen={onOpenItem} />
      ) : (
        <View style={st.listStack}>
          {filteredItems.map((item) => (
            <ResourceListCard key={item.id} item={item} onOpen={() => onOpenItem(item)} />
          ))}
        </View>
      )}
    </View>
  );
}

function CardGrid({
  items,
  wide,
  onOpen,
}: {
  items: readonly CatalogItem[];
  wide: boolean;
  onOpen: (item: CatalogItem) => void;
}) {
  return (
    <View style={[st.grid, wide && st.gridWide]}>
      {items.map((item) => (
        <ResourceGridCard key={item.id} item={item} wide={wide} onOpen={() => onOpen(item)} />
      ))}
    </View>
  );
}

function ResourceGridCard({
  item,
  wide,
  onOpen,
}: {
  item: CatalogItem;
  wide: boolean;
  onOpen: () => void;
}) {
  const showProgress = item.progress !== null && item.progress > 0 && item.progress < 100;
  const thumbSrc = coverSource(item.cover, API_URL);
  const isVideo = item.kind === 'video' || item.kind === 'lesson';
  return (
    <View style={[st.card, wide && st.cardHalf]}>
      <Tap
        role="link"
        label={`${item.title}, ${item.typeLabel}, ${item.meta}`}
        hint={item.ctaLabel}
        onPress={onOpen}
        style={st.cardTop}
        hoverStyle={st.hoverSoft}>
        {thumbSrc ? (
          <View style={isVideo ? st.thumbVideoWrap : st.thumbWrap}>
            <Image decorative source={thumbSrc} style={st.thumbFill} contentFit="cover" />
            {isVideo ? (
              <View style={st.playOverlay}>
                <Icon name="playFill" size={IconSize.inline} color={Maple.white} />
              </View>
            ) : null}
          </View>
        ) : (
          <View style={isVideo ? st.thumbVideoIcon : st.thumbIcon}>
            <Icon name={item.icon} size={IconSize.section} color={Maple.blue} />
          </View>
        )}
        <View style={st.grow}>
          <View style={st.badgeRow}>
            <Badge label={item.typeLabel} tone={item.completed ? 'good' : 'info'} />
            {item.term ? <Type role="meta">{`Term ${item.term}`}</Type> : null}
          </View>
          <Type role="label" lines={2}>
            {item.title}
          </Type>
          <Type role="meta" lines={2}>
            {item.meta}
          </Type>
        </View>
      </Tap>

      {showProgress && item.progress !== null ? (
        <View style={st.progWrap}>
          <ProgressBar label={`${Math.round(item.progress)}% complete`} value={item.progress / 100} />
        </View>
      ) : null}

      <View style={st.cardFoot}>
        <View style={st.grow}>
          {item.completed ? (
            <View style={st.doneTag}>
              <Icon name="check" size={IconSize.inline - 2} color={Maple.successText} />
              <Type role="meta">Completed</Type>
            </View>
          ) : (
            <Type role="meta" lines={1}>
              {item.topicName || 'Subject-wide'}
            </Type>
          )}
        </View>
        <Button
          label={item.ctaLabel}
          variant={item.kind === 'exercise' || item.kind === 'book' || item.kind === 'notes' ? 'primary' : 'secondary'}
          size="compact"
          onPress={onOpen}
        />
      </View>
    </View>
  );
}

function ResourceListCard({ item, onOpen }: { item: CatalogItem; onOpen: () => void }) {
  const thumbSrc = coverSource(item.cover, API_URL);
  return (
    <View style={st.listRow}>
      <Tap
        role="link"
        label={`${item.title}, ${item.typeLabel}, ${item.meta}`}
        onPress={onOpen}
        style={st.listMain}
        hoverStyle={st.hoverSoft}>
        {thumbSrc ? (
          <Image decorative source={thumbSrc} style={st.listThumb} contentFit="cover" />
        ) : (
          <View style={st.listIcon}>
            <Icon name={item.icon} size={IconSize.inline} color={Maple.blue} />
          </View>
        )}
        <View style={st.grow}>
          <Type role="label" lines={1}>
            {item.title}
          </Type>
          <Type role="meta" lines={1}>
            {[item.typeLabel, item.term ? `Term ${item.term}` : '', item.meta].filter(Boolean).join(' · ')}
          </Type>
        </View>
      </Tap>
      <Button label={item.ctaLabel} variant="secondary" size="compact" onPress={onOpen} />
    </View>
  );
}

const THUMB_W = 64;
const THUMB_H = 82;
const VIDEO_THUMB_W = 104;
const VIDEO_THUMB_H = 66;
const LIST_THUMB = 40;

const st = StyleSheet.create({
  hub: {
    backgroundColor: Maple.white,
    borderWidth: 1,
    borderColor: Maple.border,
    borderRadius: Radii.panel,
    padding: Space.md,
    gap: Space.md,
  },
  head: { gap: Space.xxs },
  grow: { flex: 1, minWidth: 0, gap: Space.xxs },
  scope: { flexGrow: 1, flexShrink: 1, flexBasis: 180, minWidth: 180 },
  catRow: { gap: Space.xs, paddingBottom: Space.xxs },
  catTile: {
    minWidth: 88,
    alignItems: 'center',
    gap: Space.xxs,
    paddingVertical: Space.sm,
    paddingHorizontal: Space.sm,
    borderRadius: Radii.card,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
  },
  catTileOn: {
    borderColor: Maple.blue,
    backgroundColor: Maple.blueSoft,
  },
  catIcon: {
    width: Space.xl,
    height: Space.xl,
    borderRadius: Radii.control,
    backgroundColor: Maple.blueSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catIconOn: { backgroundColor: Maple.blue },
  filterBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: Space.xs,
  },
  filterPills: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Space.xs },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xxs,
    paddingVertical: Space.xs,
    paddingHorizontal: Space.sm,
    borderRadius: Radii.controlLarge,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
    maxWidth: 220,
  },
  pillOn: { borderColor: Maple.blueLine, backgroundColor: Maple.blueSoft },
  clearBtn: {
    paddingVertical: Space.xs,
    paddingHorizontal: Space.sm,
    borderRadius: Radii.controlLarge,
    backgroundColor: Maple.blueSoft,
  },
  searchWrap: { flexGrow: 1, flexBasis: 220, maxWidth: 340 },
  resultsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Space.xs,
    paddingTop: Space.xxs,
    borderTopWidth: 1,
    borderTopColor: Maple.border,
  },
  viewSwitch: {
    flexDirection: 'row',
    borderWidth: 1,
    borderColor: Maple.border,
    borderRadius: Radii.control,
    overflow: 'hidden',
  },
  viewBtn: { paddingVertical: Space.xs, paddingHorizontal: Space.xs, backgroundColor: Maple.white },
  viewBtnOn: { backgroundColor: Maple.blue },
  sectionsStack: { gap: Space.lg },
  section: { gap: Space.sm },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.sm,
  },
  // A long name wraps beside "View all", which stays on the page.
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, flexShrink: 1 },
  sectionTitle: { flexShrink: 1 },
  viewAllLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingVertical: Space.xxs,
    paddingHorizontal: Space.xs,
    borderRadius: Radii.control,
  },
  grid: { gap: Space.sm },
  gridWide: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm },
  card: {
    backgroundColor: Maple.white,
    borderWidth: 1,
    borderColor: Maple.border,
    borderRadius: Radii.card,
    padding: Space.sm,
    gap: Space.xs,
  },
  cardHalf: { width: '48.5%', flexGrow: 1, minWidth: 260 },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.sm, borderRadius: Radii.control },
  thumbWrap: {
    width: THUMB_W,
    height: THUMB_H,
    borderRadius: Radii.control,
    overflow: 'hidden',
    backgroundColor: Maple.blueSoft,
  },
  thumbVideoWrap: {
    width: VIDEO_THUMB_W,
    height: VIDEO_THUMB_H,
    borderRadius: Radii.control,
    overflow: 'hidden',
    backgroundColor: Maple.navyDeep,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbFill: { width: '100%', height: '100%' },
  playOverlay: {
    position: 'absolute',
    width: Space.xl,
    height: Space.xl,
    borderRadius: Radii.pill,
    backgroundColor: Maple.blue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbIcon: {
    width: THUMB_W,
    height: THUMB_H,
    borderRadius: Radii.control,
    backgroundColor: Maple.blueSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbVideoIcon: {
    width: VIDEO_THUMB_W,
    height: VIDEO_THUMB_H,
    borderRadius: Radii.control,
    backgroundColor: Maple.blueSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, flexWrap: 'wrap' },
  progWrap: { paddingTop: Space.xxs },
  cardFoot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    paddingTop: Space.xs,
    borderTopWidth: 1,
    borderTopColor: Maple.border,
  },
  doneTag: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs },
  listStack: {
    borderWidth: 1,
    borderColor: Maple.border,
    borderRadius: Radii.card,
    overflow: 'hidden',
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    paddingVertical: Space.xs,
    paddingHorizontal: Space.sm,
    borderBottomWidth: 1,
    borderBottomColor: Maple.border,
    backgroundColor: Maple.white,
  },
  listMain: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  listThumb: {
    width: LIST_THUMB,
    height: LIST_THUMB,
    borderRadius: Radii.control,
    backgroundColor: Maple.blueSoft,
  },
  listIcon: {
    width: LIST_THUMB,
    height: LIST_THUMB,
    borderRadius: Radii.control,
    backgroundColor: Maple.blueSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hoverSoft: { backgroundColor: Maple.blueSoft },
});
