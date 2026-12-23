/** The learner's Assignments page, from Edwin's reference (21 Dec 2026): what to do next, the list, projects and subjects. */
import { router } from 'expo-router';
import { type ReactNode, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';

import { Icon } from '@/components/icon';
import type { Picture } from '@/components/picture';
import { PageScroll } from '@/components/shell/PageScroll';
import { EmptyState, usePageTitle } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { PAGE_TITLE } from '@/lib/fonts/type';

import { filterWork, type KindFilter, subjectCards, subjectOf, type SubjectPractice, upNext, type WorkFilter } from './hub-data';
import { type ProjectCard, ProjectWork, SubjectPracticeCards, UpNextBanner, WorkListRow } from './HubParts';
import type { WorkRow } from './work-data';

/** From this width the list and the projects stand side by side, and the banner has its art. */
const DESKTOP = 1020;
const PHONE = 640;
const CARDS = { projects: 3, subjects: 4 } as const;

const TABS: readonly { value: WorkFilter['state']; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'due', label: 'Due soon' },
  { value: 'draft', label: 'Offline drafts' },
  { value: 'submitted', label: 'Submitted' },
  { value: 'graded', label: 'Marked' },
];
const KINDS: readonly { value: KindFilter; label: string }[] = [
  { value: 'assignments', label: 'Assignments' },
  { value: 'checks', label: 'Topic checks' },
  { value: 'all', label: 'Everything' },
];
const START: WorkFilter = { state: 'all', subject: null, kind: 'assignments', query: '' };

interface AssignmentsHubProps {
  readonly rows: readonly WorkRow[];
  readonly projects: readonly ProjectCard[];
  readonly subjects: readonly SubjectPractice[];
  readonly art: Picture | null;
  /** Loading, an error or the set-up reminder, above the banner. */
  readonly notice?: ReactNode;
  /** False until the list has been read, so an empty list isn't called empty too soon. */
  readonly ready?: boolean;
}

function Choice({ label, chosen, onPress }: { label: string; chosen: boolean; onPress: () => void }) {
  return (
    <Pressable style={[styles.choice, chosen && styles.choiceOn]} onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked: chosen }}>
      <Text style={[styles.choiceText, chosen && styles.choiceTextOn]}>{label}</Text>
    </Pressable>
  );
}

function FilterPanel({ filter, subjects, onChange }: { filter: WorkFilter; subjects: readonly string[]; onChange: (next: Partial<WorkFilter>) => void }) {
  return (
    <View style={styles.panel}>
      <View style={styles.choices} accessibilityRole="radiogroup" accessibilityLabel="Show">
        <Text style={styles.panelLabel}>Show</Text>
        {KINDS.map((k) => (
          <Choice key={k.value} label={k.label} chosen={filter.kind === k.value} onPress={() => onChange({ kind: k.value })} />
        ))}
      </View>
      <View style={styles.choices} accessibilityRole="radiogroup" accessibilityLabel="Subject">
        <Text style={styles.panelLabel}>Subject</Text>
        <Choice label="All" chosen={filter.subject === null} onPress={() => onChange({ subject: null })} />
        {subjects.map((s) => (
          <Choice key={s} label={s} chosen={filter.subject === s} onPress={() => onChange({ subject: s })} />
        ))}
      </View>
    </View>
  );
}

function Tabs({ state, all, onChange }: { state: WorkFilter['state']; all: number; onChange: (state: WorkFilter['state']) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabs} contentContainerStyle={styles.tabRow} accessibilityRole="tablist">
      {TABS.map((t) => {
        const on = t.value === state;
        return (
          <Pressable key={t.value} style={[styles.tab, on && styles.tabOn]} onPress={() => onChange(t.value)} accessibilityRole="tab" accessibilityState={{ selected: on }}>
            <View style={[styles.tabPill, on && styles.tabPillOn]}>
              <Text style={[styles.tabText, on && styles.tabTextOn]}>{t.value === 'all' ? `${t.label}   ${all}` : t.label}</Text>
            </View>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function AssignmentsHub({ rows, projects, subjects, art, notice, ready = true }: AssignmentsHubProps) {
  const titleType = usePageTitle();
  const { width } = useWindowDimensions();
  const desktop = width >= DESKTOP;
  const phone = width < PHONE;
  const [filter, setFilter] = useState<WorkFilter>(START);
  const [filterOpen, setFilterOpen] = useState(false);

  const change = (next: Partial<WorkFilter>) => setFilter((f) => ({ ...f, ...next }));
  const names = useMemo(() => [...new Set(rows.map(subjectOf))], [rows]);
  const shown = useMemo(() => filterWork(rows, filter), [rows, filter]);
  const all = useMemo(() => filterWork(rows, { ...filter, state: 'all' }).length, [rows, filter]);
  const cards = useMemo(() => subjectCards(subjects, rows).slice(0, CARDS.subjects), [subjects, rows]);
  const next = upNext(rows);
  const narrowed = filter.kind !== START.kind || filter.subject !== null;

  return (
    <PageScroll style={styles.page} contentContainerStyle={[styles.scroll, phone && styles.scrollPhone]}>
      <View style={styles.crumbs}>
        <Pressable onPress={() => router.push('/')} accessibilityRole="link">
          <Text style={styles.crumb}>Learning</Text>
        </Pressable>
        <Text style={styles.crumb}>/</Text>
        <Text style={styles.crumbHere}>Assignments</Text>
      </View>
      <View style={[styles.top, phone && styles.topPhone]}>
        <Text style={[styles.title, phone && styles.titlePhone, titleType]} {...PAGE_TITLE}>
          Assignments
        </Text>
        <View style={[styles.controls, phone && styles.controlsPhone]}>
          <View style={[styles.search, phone && styles.searchPhone]}>
            <Icon name="search" size={20} color={Maple.body} />
            <TextInput
              style={styles.searchInput}
              value={filter.query}
              onChangeText={(query) => change({ query })}
              placeholder="Search assignments, topics or subjects..."
              placeholderTextColor={Maple.secondary}
              accessibilityLabel="Search assignments, topics or subjects"
            />
            {filter.query ? (
              <Pressable onPress={() => change({ query: '' })} accessibilityRole="button" accessibilityLabel="Clear the search">
                <Icon name="close" size={16} color={Maple.secondary} />
              </Pressable>
            ) : null}
          </View>
          <Pressable
            style={[styles.filter, (filterOpen || narrowed) && styles.filterOn]}
            onPress={() => setFilterOpen((open) => !open)}
            accessibilityRole="button"
            accessibilityState={{ expanded: filterOpen }}>
            <Icon name="funnel" size={18} color={Maple.navy} />
            <Text style={styles.filterText}>Filter</Text>
          </Pressable>
        </View>
      </View>
      {filterOpen ? <FilterPanel filter={filter} subjects={names} onChange={change} /> : null}
      {notice}
      {next ? <UpNextBanner work={next} art={art} wide={desktop} phone={phone} /> : null}
      <View style={[styles.columns, desktop && styles.columnsWide]}>
        <View style={[styles.list, desktop && styles.listWide]}>
          <Tabs state={filter.state} all={all} onChange={(state) => change({ state })} />
          {ready && shown.length === 0 ? (
            <EmptyState icon="clipboard" title="Nothing here" body={rows.length ? 'No work matches what you chose.' : 'New work from your teachers appears here.'} />
          ) : null}
          {shown.map((w, i) => (
            <WorkListRow key={w.id} work={w} last={i === shown.length - 1} phone={phone} />
          ))}
        </View>
        {projects.length > 0 ? (
          <View style={desktop && styles.projects}>
            <ProjectWork projects={projects.slice(0, CARDS.projects)} phone={phone} />
          </View>
        ) : null}
      </View>
      {cards.length > 0 ? <SubjectPracticeCards cards={cards} columns={desktop ? 4 : phone ? 1 : 2} /> : null}
    </PageScroll>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: Maple.canvas },
  scroll: { width: '100%', maxWidth: 1400, alignSelf: 'center', gap: Space.md, padding: Space.xl, paddingTop: Space.sm, paddingBottom: Space.xxxl },
  scrollPhone: { padding: Space.md, paddingBottom: Space.xxxl },

  crumbs: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  crumb: { ...TypeScale.nav, color: Maple.secondary },
  crumbHere: { ...TypeScale.nav, fontWeight: '700', color: Maple.navy },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Space.md },
  topPhone: { flexDirection: 'column', alignItems: 'stretch', gap: Space.sm },
  title: { ...TypeScale.displayTitle, color: Maple.navy },
  titlePhone: TypeScale.displayTitlePhone,
  controls: { flexDirection: 'row', alignItems: 'center', gap: Space.md, flexShrink: 1 },
  controlsPhone: { gap: Space.xs },
  search: { width: 386, flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: Space.sm, height: 40, paddingHorizontal: Space.sm, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.borderStrong, backgroundColor: Maple.surface },
  searchPhone: { flex: 1, width: undefined },
  searchInput: { flex: 1, minWidth: 0, ...TypeScale.body, lineHeight: undefined, color: Maple.body },
  filter: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, height: 40, paddingHorizontal: Space.md, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.borderStrong, backgroundColor: Maple.surface },
  filterOn: { borderColor: Maple.blue, backgroundColor: Maple.blueSoft },
  filterText: { ...TypeScale.button, color: Maple.navy },

  panel: { gap: Space.sm, padding: Space.sm, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  choices: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.xs },
  panelLabel: { ...TypeScale.label, width: 60, color: Maple.secondary },
  choice: { paddingHorizontal: Space.sm, minHeight: 32, justifyContent: 'center', borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border },
  choiceOn: { borderColor: Maple.blue, backgroundColor: Maple.blue },
  choiceText: { ...TypeScale.label, color: Maple.body },
  choiceTextOn: { color: Maple.white },

  columns: { gap: Space.md },
  columnsWide: { flexDirection: 'row', alignItems: 'stretch' },
  list: { padding: Space.sm, paddingTop: 0, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  listWide: { flex: 1.44, minWidth: 0 },
  projects: { flex: 1, minWidth: 0 },

  tabs: { flexGrow: 0, marginHorizontal: -Space.sm, marginBottom: Space.xs, borderBottomWidth: 1, borderBottomColor: Maple.border },
  tabRow: { gap: Space.md, paddingHorizontal: Space.sm },
  tab: { paddingTop: Space.xs, paddingBottom: Space.xs, paddingHorizontal: Space.xs, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabOn: { borderBottomColor: Maple.blue },
  tabPill: { minHeight: 32, justifyContent: 'center', paddingHorizontal: Space.md, borderRadius: Radii.control },
  tabPillOn: { backgroundColor: Maple.blue },
  tabText: { ...TypeScale.body, fontWeight: '500', color: Maple.navy },
  tabTextOn: { fontWeight: '600', color: Maple.white },
});
