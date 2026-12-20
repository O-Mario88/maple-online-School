import { LinearGradient } from 'expo-linear-gradient';
import { type Href, router } from 'expo-router';
import { Fragment, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image, type Picture } from '@/components/picture';
import { PageScroll } from '@/components/shell/PageScroll';
import { Button, EmptyState, ErrorText, Loading } from '@/components/ui';
import { useLearnerWork } from '@/features/learner/assignments/work-api';
import type { WorkRow, WorkState } from '@/features/learner/assignments/work-data';
import { learnerAssetSource, useLearnerProjectBoard } from '@/features/learner/records-api';
import { teamBadge } from '@/features/learner/subjects/project';
import { useLearnerProjects } from '@/features/learner/subjects/project-api';
import { useSubjectLibrary } from '@/features/learner/subjects/subjects-api';
import { PAGE_TITLE } from '@/lib/fonts/type';
import type { IconName } from '@/lib/icons';
import { mockData } from '@/lib/mock';

const NAVY = '#2A4A73';
const HERO_LEFT = '#1B385C';
const HERO_RIGHT = '#2A507D';
const INK = '#13233A';
const BODY = '#4A5E75';
const MUTED = '#667B94';
const BORDER = '#DCE5F0';
const PAGE_BG = '#F1F5FA';
const GREEN = '#2B8A4E';
const GREEN_SOFT = '#DEF3E5';
const GREEN_TEXT = '#1B6B3B';
const AMBER_SOFT = '#FDECC8';
const AMBER_TEXT = '#8C5310';
const BLUE_SOFT = '#EAF1FA';
const ORANGE_SOFT = '#FEF1E1';
const ORANGE_TEXT = '#B35B12';
const TEAL_SOFT = '#E4F4F2';
const TEAL_TEXT = '#1B6B64';

type FilterKey = WorkState | 'all';

const FILTERS: readonly { value: FilterKey; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'due', label: 'Due soon' },
  { value: 'draft', label: 'Offline drafts' },
  { value: 'submitted', label: 'Submitted' },
  { value: 'graded', label: 'Marked' },
];

function subjectVisual(subject: string): { icon: IconName; bg: string; color: string } {
  const low = subject.toLowerCase();
  if (low.includes('math')) return { icon: 'calculator', bg: BLUE_SOFT, color: NAVY };
  if (low.includes('bio')) return { icon: 'leaf', bg: GREEN_SOFT, color: GREEN_TEXT };
  if (low.includes('eng')) return { icon: 'book', bg: ORANGE_SOFT, color: ORANGE_TEXT };
  if (low.includes('geo')) return { icon: 'globe', bg: GREEN_SOFT, color: GREEN_TEXT };
  if (low.includes('phy')) return { icon: 'atom', bg: BLUE_SOFT, color: NAVY };
  if (low.includes('chem')) return { icon: 'flask', bg: TEAL_SOFT, color: TEAL_TEXT };
  return { icon: 'doc', bg: BLUE_SOFT, color: NAVY };
}

function extractSubjectName(subjectLine: string): string {
  const parts = subjectLine.split('·').map((s) => s.trim()).filter(Boolean);
  return parts.length >= 2 ? parts[1] : parts[0] || 'Subject';
}

const openAssignment = (w: WorkRow) =>
  router.push(
    w.state === 'graded'
      ? { pathname: '/learn/assignments/[id]/feedback', params: { id: w.id } }
      : { pathname: '/learn/assignments/[id]', params: { id: w.id } },
  );

interface ProjectCardItem {
  readonly id: string;
  readonly title: string;
  readonly team: string;
  readonly done: number;
  readonly total: number;
  readonly extraLabel?: string;
  readonly photo: Picture;
  readonly onPress: () => void;
}

/** Connected milestone circles (✓───✓───○), white on dark hero or green on light cards. */
function StepDots({ done, total, light = false }: { done: number; total: number; light?: boolean }) {
  const count = Math.max(1, Math.min(6, total));
  return (
    <View style={styles.dotsRow}>
      {Array.from({ length: count }, (_, i) => {
        const complete = i < done;
        return (
          <Fragment key={i}>
            {i > 0 ? (
              <View
                style={[
                  styles.dotLine,
                  light ? styles.dotLineLight : complete ? styles.dotLineGreen : styles.dotLineMuted,
                ]}
              />
            ) : null}
            <View
              style={[
                styles.dotCircle,
                light
                  ? complete
                    ? styles.dotLightDone
                    : styles.dotLightOpen
                  : complete
                    ? styles.dotGreenDone
                    : styles.dotGreenOpen,
              ]}>
              {complete ? <Icon name="check" size={10} color={light ? HERO_LEFT : '#FFFFFF'} /> : null}
            </View>
          </Fragment>
        );
      })}
    </View>
  );
}

/** Image 1 Hero Banner: Blueprint navy with y = ax² + bx + c parabola art, 4 step circles, and "Resume work →". */
function UpNextBanner({
  item,
  blueprint,
  isPhone,
}: {
  item: WorkRow;
  blueprint?: Picture;
  isPhone: boolean;
}) {
  const isGarden = item.title.toLowerCase().includes('school garden');
  const doneSteps = item.state === 'submitted' || item.state === 'graded' ? 4 : item.state === 'draft' || isGarden ? 3 : 1;
  const dueHeadline = item.due.includes('·') ? `Due ${item.due.replace(' · ', ' at ').toLowerCase()}` : item.due;

  return (
    <LinearGradient colors={[HERO_LEFT, HERO_RIGHT]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={[styles.hero, isPhone && styles.heroPhone]}>
      {!isPhone && blueprint ? (
        <Image
          source={blueprint}
          style={styles.heroBlueprint}
          contentFit="cover"
          accessibilityLabel="Quadratic parabola and drafting blueprint background"
        />
      ) : null}
      <View style={styles.heroContent}>
        <Text style={styles.heroKicker}>{`Up next  ·  ${dueHeadline}`}</Text>
        <Text style={[styles.heroTitle, isPhone && styles.heroTitlePhone]} numberOfLines={2}>
          {item.title}
        </Text>
        <View style={[styles.heroActionRow, isPhone && styles.heroActionRowPhone]}>
          <Text style={styles.heroSteps}>{`${doneSteps} of 4 steps complete`}</Text>
          <StepDots done={doneSteps} total={4} light />
          <Pressable style={styles.heroBtn} onPress={() => openAssignment(item)} accessibilityRole="button">
            <Text style={styles.heroBtnText}>Resume work</Text>
            <Icon name="arrowRight" size={14} color={INK} />
          </Pressable>
        </View>
      </View>
    </LinearGradient>
  );
}

/** Image 1 Right Card: Project work with All projects → link, real photos, Team A/B/C pills & green milestone dots. */
function ProjectWorkCard({ items, isPhone }: { items: readonly ProjectCardItem[]; isPhone: boolean }) {
  if (items.length === 0) return null;
  return (
    <View style={styles.card}>
      <View style={styles.cardHeadRow}>
        <Text style={styles.cardHeading}>Project work</Text>
        <Pressable style={styles.headLink} onPress={() => router.push('/learn/projects' as Href)} accessibilityRole="button">
          <Text style={styles.headLinkText}>All projects</Text>
          <Icon name="arrowRight" size={14} color={NAVY} />
        </Pressable>
      </View>

      <View style={styles.projList}>
        {items.slice(0, 3).map((p, idx) => (
          <Pressable
            key={p.id}
            style={[styles.projRow, idx > 0 && styles.rowDivider]}
            onPress={p.onPress}
            accessibilityRole="button"
            accessibilityLabel={p.title}>
            <View style={[styles.projThumbWrap, isPhone && styles.projThumbWrapPhone]}>
              {p.photo ? (
                <Image source={p.photo} style={styles.projThumb} contentFit="cover" accessibilityLabel={`${p.title} photo`} />
              ) : (
                <View style={styles.projThumbFallback}>
                  <Icon name="target" size={20} color={NAVY} />
                </View>
              )}
            </View>
            <View style={styles.projBody}>
              <Text style={styles.projTitle} numberOfLines={1}>
                {p.title}
              </Text>
              <View style={styles.teamPill}>
                <Icon name="people" size={11} color={BODY} />
                <Text style={styles.teamPillText}>{p.team}</Text>
              </View>
              <Text style={styles.projMilestones}>{`Milestones: ${p.done} of ${p.total}`}</Text>
              {p.extraLabel ? <Text style={styles.projMilestones}>{p.extraLabel}</Text> : null}
              <StepDots done={p.done} total={p.total} />
            </View>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

interface SubjectCardItem {
  readonly key: string;
  readonly name: string;
  readonly levelName: string;
  readonly topics: number;
  readonly resources: number;
  readonly detail: string;
  readonly onPress: () => void;
}

/** Image 1 Bottom Card: Activities & exercises in your subjects + Subject library → + 4-column cards. */
function SubjectsSection({ items, isDesktop, isPhone }: { items: readonly SubjectCardItem[]; isDesktop: boolean; isPhone: boolean }) {
  if (items.length === 0) return null;
  const cols = isDesktop ? 4 : isPhone ? 1 : 2;
  const cardWidth = cols === 4 ? '23.8%' : cols === 2 ? '48.8%' : '100%';

  return (
    <View style={styles.card}>
      <View style={styles.cardHeadRow}>
        <Text style={styles.cardHeading}>Activities & exercises in your subjects</Text>
        <Pressable style={styles.headLink} onPress={() => router.push('/learn/subjects' as Href)} accessibilityRole="button">
          <Text style={styles.headLinkText}>Subject library</Text>
          <Icon name="arrowRight" size={14} color={NAVY} />
        </Pressable>
      </View>

      <View style={styles.subjectsGrid}>
        {items.slice(0, 4).map((sub) => {
          const vis = subjectVisual(sub.name);
          return (
            <Pressable
              key={sub.key}
              style={[styles.subjectCard, { width: cardWidth as unknown as number }]}
              onPress={sub.onPress}
              accessibilityRole="button">
              <View style={styles.subjectTop}>
                <View style={[styles.iconTile, { backgroundColor: vis.bg }]}>
                  <Icon name={vis.icon} size={18} color={vis.color} />
                </View>
                <View style={styles.flex}>
                  <Text style={styles.subjectName} numberOfLines={1}>
                    {sub.name}
                  </Text>
                  <Text style={styles.subjectSub} numberOfLines={1}>
                    {sub.detail}
                  </Text>
                </View>
                <Icon name="chevronRight" size={15} color={MUTED} />
              </View>
              <View style={styles.subjectBottom}>
                <View style={styles.subjectStat}>
                  <Icon name="doc" size={13} color={MUTED} />
                  <Text style={styles.subjectStatText}>{`${sub.topics} topics`}</Text>
                </View>
                <View style={styles.subjectStat}>
                  <Icon name="layers" size={13} color={MUTED} />
                  <Text style={styles.subjectStatText}>{`${sub.resources} resources`}</Text>
                </View>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function StatusBadge({ w }: { w: WorkRow }) {
  if (w.state === 'graded' && w.score !== undefined) {
    return (
      <View style={[styles.badgePill, styles.pillGreen]}>
        <Icon name="award" size={12} color={GREEN_TEXT} />
        <Text style={[styles.badgeText, styles.pillGreenText]}>{`${w.score}/${w.max}`}</Text>
      </View>
    );
  }
  if (w.state === 'submitted') {
    return (
      <View style={[styles.badgePill, styles.pillGreen]}>
        <Icon name="check" size={12} color={GREEN_TEXT} />
        <Text style={[styles.badgeText, styles.pillGreenText]}>Submitted</Text>
      </View>
    );
  }
  if (w.state === 'draft') {
    return (
      <View style={[styles.badgePill, styles.pillAmber]}>
        <Icon name="edit" size={11} color={AMBER_TEXT} />
        <Text style={[styles.badgeText, styles.pillAmberText]}>Draft</Text>
      </View>
    );
  }
  return (
    <View style={[styles.badgePill, styles.pillAmber]}>
      <Icon name="clock" size={11} color={AMBER_TEXT} />
      <Text style={[styles.badgeText, styles.pillAmberText]}>Due</Text>
    </View>
  );
}

function AssignmentsHub({
  rows,
  projects,
  subjects,
  heroBlueprint,
  loading,
  errorMessage,
}: {
  rows: readonly WorkRow[];
  projects: readonly ProjectCardItem[];
  subjects: readonly SubjectCardItem[];
  heroBlueprint?: Picture;
  loading?: boolean;
  errorMessage?: string;
}) {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 1020;
  const isPhone = width < 640;

  const [filter, setFilter] = useState<FilterKey>('all');
  const [query, setQuery] = useState('');
  const [filterOpen, setFilterOpen] = useState(false);
  const [subjectFilter, setSubjectFilter] = useState<string>('All');

  const availableSubjects = useMemo(() => {
    const set = new Set<string>();
    for (const r of rows) set.add(extractSubjectName(r.subject));
    return ['All', ...Array.from(set)];
  }, [rows]);

  const upNext = useMemo(() => {
    if (rows.length === 0) return null;
    const garden = rows.find((r) => r.title.toLowerCase().includes('school garden'));
    if (garden) return garden;
    return rows.find((r) => r.state === 'draft' || r.state === 'due') ?? rows[0];
  }, [rows]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((w) => {
      if (filter !== 'all' && w.state !== filter) return false;
      if (subjectFilter !== 'All' && extractSubjectName(w.subject) !== subjectFilter) return false;
      if (q && !w.title.toLowerCase().includes(q) && !w.subject.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [rows, filter, subjectFilter, query]);

  return (
    <PageScroll style={styles.page} contentContainerStyle={[styles.scroll, isPhone && styles.scrollPhone]}>
      <View style={styles.container}>
        {/* Top Row: Assignments + inline search input + Filter button (Image 1) */}
        <View style={[styles.topRow, isPhone && styles.topRowPhone]}>
          <Text style={[styles.pageTitle, isPhone && styles.pageTitlePhone]} {...PAGE_TITLE}>
            Assignments
          </Text>
          <View style={[styles.topControls, isPhone && styles.topControlsPhone]}>
            <View style={[styles.searchBox, isPhone && styles.searchBoxPhone]}>
              <Icon name="search" size={15} color={MUTED} />
              <TextInput
                style={styles.searchInput}
                value={query}
                onChangeText={setQuery}
                placeholder="Search assignments, topics or subjects..."
                placeholderTextColor={MUTED}
                accessibilityLabel="Search assignments input"
              />
              {query ? (
                <Pressable onPress={() => setQuery('')} accessibilityRole="button" accessibilityLabel="Clear search">
                  <Icon name="close" size={14} color={MUTED} />
                </Pressable>
              ) : null}
            </View>
            <Pressable
              style={[styles.filterBtn, (filterOpen || subjectFilter !== 'All') && styles.filterBtnActive]}
              onPress={() => setFilterOpen((v) => !v)}
              accessibilityRole="button"
              accessibilityLabel="Filter assignments">
              <Icon name="filter" size={14} color={INK} />
              <Text style={styles.filterBtnText}>{subjectFilter === 'All' ? 'Filter' : subjectFilter}</Text>
            </Pressable>
          </View>
        </View>

        {filterOpen ? (
          <View style={styles.subjectFilterBar}>
            {availableSubjects.map((s) => {
              const active = subjectFilter === s;
              return (
                <Pressable
                  key={s}
                  style={[styles.filterPill, active && styles.filterPillActive]}
                  onPress={() => setSubjectFilter(s)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}>
                  <Text style={[styles.filterPillText, active && styles.filterPillTextActive]}>{s}</Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}

        {loading ? <Loading label="Loading your assignments" /> : null}
        {errorMessage ? <ErrorText message={errorMessage} /> : null}

        {/* Up Next Blueprint Hero Banner */}
        {upNext ? <UpNextBanner item={upNext} blueprint={heroBlueprint} isPhone={isPhone} /> : null}

        {/* 2-Column Main Row: Assignments List + Project Work */}
        <View style={[styles.mainGrid, isDesktop && styles.mainGridDesktop]}>
          <View style={[styles.card, isDesktop && styles.listCol]}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.tabsScroll}
              contentContainerStyle={styles.tabsRow}
              accessibilityRole="tablist">
              {FILTERS.map((f) => {
                const active = filter === f.value;
                const label = f.value === 'all' ? `${f.label}  ${rows.length}` : f.label;
                return (
                  <Pressable
                    key={f.value}
                    style={[styles.tabPill, active && styles.tabPillActive]}
                    onPress={() => setFilter(f.value)}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}>
                    <Text style={[styles.tabText, active && styles.tabTextActive]}>{label}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {shown.length === 0 ? (
              <View style={styles.emptyWrap}>
                <EmptyState icon="clipboard" title="Nothing here" body="New work from your teachers appears here." />
              </View>
            ) : (
              <View style={styles.rowsWrap}>
                {shown.map((w, idx) => {
                  const vis = subjectVisual(w.subject);
                  return (
                    <Pressable
                      key={w.id}
                      style={[styles.assignRow, idx > 0 && styles.rowDivider]}
                      onPress={() => openAssignment(w)}
                      accessibilityRole="button"
                      accessibilityLabel={w.title}>
                      <View style={[styles.iconTile, { backgroundColor: vis.bg }]}>
                        <Icon name={vis.icon} size={18} color={vis.color} />
                      </View>
                      <View style={styles.assignInfo}>
                        <Text style={styles.assignTitle} numberOfLines={1}>
                          {w.title}
                        </Text>
                        <Text style={styles.assignSubject} numberOfLines={1}>
                          {w.subject}
                        </Text>
                        {isPhone ? (
                          <View style={styles.dueInlinePhone}>
                            <Icon name="calendar" size={12} color={MUTED} />
                            <Text style={styles.dueDateText}>{w.due}</Text>
                          </View>
                        ) : null}
                      </View>
                      {!isPhone ? (
                        <View style={styles.dueCol}>
                          <Icon name="calendar" size={13} color={MUTED} />
                          <Text style={styles.dueDateText} numberOfLines={1}>
                            {w.due}
                          </Text>
                        </View>
                      ) : null}
                      <View style={styles.assignRight}>
                        <StatusBadge w={w} />
                        <Icon name="chevronRight" size={15} color={MUTED} />
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </View>

          {projects.length > 0 ? (
            <View style={isDesktop ? styles.projCol : undefined}>
              <ProjectWorkCard items={projects} isPhone={isPhone} />
            </View>
          ) : null}
        </View>

        {/* Bottom Card: Activities & exercises in your subjects */}
        <SubjectsSection items={subjects} isDesktop={isDesktop} isPhone={isPhone} />
      </View>
    </PageScroll>
  );
}

/** Live Assignments Hub backed by Go APIs (/learner/work, /learner/projects, /learner/project-board, /learner/subjects). */
function LiveAssignments() {
  const work = useLearnerWork();
  const subjectProjects = useLearnerProjects();
  const projectBoard = useLearnerProjectBoard();
  const library = useSubjectLibrary();

  const projects = useMemo<ProjectCardItem[]>(() => {
    const boardRows = projectBoard.data?.projects ?? [];
    if (boardRows.length > 0) {
      return boardRows.slice(0, 3).map((p, idx) => ({
        id: p.id,
        title: p.title,
        team: p.team || `Team ${String.fromCharCode(65 + idx)}`,
        done: p.milestones_done ?? Math.round((p.progress || 0) * 3),
        total: p.milestones_total || 3,
        photo: learnerAssetSource(p.thumb),
        onPress: () => router.push('/learn/projects' as Href),
      }));
    }
    const subjRows = subjectProjects.data ?? [];
    return subjRows.slice(0, 3).map((p, idx) => {
      const badge = teamBadge(p.team_status);
      const total = Math.max(1, p.milestones || 3);
      const done = Math.min(total, p.handed_in || 0);
      return {
        id: `${p.subject_key}-${p.id}`,
        title: p.title,
        team: `Team ${String.fromCharCode(65 + idx)}`,
        done,
        total,
        extraLabel: badge?.label,
        photo: learnerAssetSource('/api/v1/site/assets/learner/project-water-filter.jpg'),
        onPress: () =>
          router.push({
            pathname: '/learn/subjects/[key]',
            params: { key: p.subject_key, tab: 'projects', project: String(p.id) },
          }),
      };
    });
  }, [subjectProjects.data, projectBoard.data]);

  const subjects = useMemo<SubjectCardItem[]>(() => {
    const list = library.data?.subjects ?? [];
    return list.map((sub) => ({
      key: sub.key,
      name: sub.name,
      levelName: sub.level.name,
      topics: sub.topics,
      resources: sub.resources,
      detail: `${sub.level.name} · ${sub.topics} topics · ${sub.resources} resources`,
      onPress: () => router.push({ pathname: '/learn/subjects/[key]', params: { key: sub.key } }),
    }));
  }, [library.data]);

  const ctx = library.data?.context;
  const setupBanner =
    ctx && !ctx.ready ? (
      <View style={styles.setupBanner}>
        <Text style={styles.setupText}>Pick your class (P4–S6) and subjects so their activities and exercises open here.</Text>
        <Button label="Set up learning" compact onPress={() => router.push('/get-started' as Href)} />
      </View>
    ) : null;

  return (
    <>
      {setupBanner}
      <AssignmentsHub
        rows={work.data ?? []}
        projects={projects}
        subjects={subjects}
        heroBlueprint={learnerAssetSource('/api/v1/site/assets/learner/assign-hero-blueprint.png')}
        loading={work.isPending && !work.data}
        errorMessage={work.error?.message}
      />
    </>
  );
}

function DesignAssignments() {
  const m = mockData()!;
  const projects = useMemo<ProjectCardItem[]>(
    () =>
      m.learner.projectsPage.projects.slice(0, 3).map((p, idx) => ({
        id: p.id,
        title: p.title,
        team: p.team || `Team ${String.fromCharCode(65 + idx)}`,
        done: p.milestonesDone ?? Math.round(p.progress * 3),
        total: p.milestonesTotal ?? 3,
        photo: p.thumb,
        onPress: () => router.push('/learn/projects' as Href),
      })),
    [m],
  );
  const subjects: SubjectCardItem[] = [
    { key: 'maths', name: 'Mathematics', levelName: 'S3', topics: 14, resources: 42, detail: 'S3 · Quadratic equations', onPress: () => router.push('/learn/subjects' as Href) },
    { key: 'bio', name: 'Biology', levelName: 'S3', topics: 13, resources: 36, detail: 'S3 · Cell division', onPress: () => router.push('/learn/subjects' as Href) },
    { key: 'eng', name: 'English', levelName: 'S3', topics: 12, resources: 28, detail: 'S3 · Argument and persuasion', onPress: () => router.push('/learn/subjects' as Href) },
    { key: 'geo', name: 'Geography', levelName: 'S3', topics: 11, resources: 30, detail: 'S3 · Weather and climate', onPress: () => router.push('/learn/subjects' as Href) },
  ];

  return (
    <AssignmentsHub
      rows={m.learner.assignments as readonly WorkRow[]}
      projects={projects}
      subjects={subjects}
      heroBlueprint={m.learner.assignmentWork.heroBlueprint}
    />
  );
}

/** Learner Assignments Hub matching authoritative reference Image 1. */
export default function AssignmentsScreen() {
  const design = useMemo(() => mockData() != null, []);
  return design ? <DesignAssignments /> : <LiveAssignments />;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  page: { flex: 1, backgroundColor: PAGE_BG },
  scroll: { alignItems: 'center', paddingVertical: 18, paddingHorizontal: 22, paddingBottom: 48 },
  scrollPhone: { paddingVertical: 12, paddingHorizontal: 14, paddingBottom: 36 },
  container: { width: '100%', maxWidth: 1340, gap: 16 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 14 },
  topRowPhone: { flexDirection: 'column', alignItems: 'stretch', gap: 10 },
  pageTitle: { fontSize: 28, fontWeight: '800', color: INK, letterSpacing: -0.6 },
  pageTitlePhone: { fontSize: 23 },
  topControls: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  topControlsPhone: { width: '100%' },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    width: 310,
    height: 38,
    paddingHorizontal: 12,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#D0DCEB',
    backgroundColor: '#FFFFFF',
  },
  searchBoxPhone: { flex: 1, width: undefined },
  searchInput: { flex: 1, fontSize: 13, color: INK },
  filterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    height: 38,
    paddingHorizontal: 14,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#D0DCEB',
    backgroundColor: '#FFFFFF',
  },
  filterBtnActive: { borderColor: NAVY, backgroundColor: BLUE_SOFT },
  filterBtnText: { fontSize: 13, fontWeight: '600', color: INK },
  subjectFilterBar: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  filterPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: '#D0DCEB',
    backgroundColor: '#FFFFFF',
  },
  filterPillActive: { backgroundColor: NAVY, borderColor: NAVY },
  filterPillText: { fontSize: 12.5, fontWeight: '600', color: BODY },
  filterPillTextActive: { color: '#FFFFFF' },
  hero: {
    borderRadius: 14,
    paddingHorizontal: 26,
    paddingVertical: 22,
    overflow: 'hidden',
    position: 'relative',
    minHeight: 134,
    justifyContent: 'center',
  },
  heroPhone: { padding: 18, minHeight: 0 },
  heroBlueprint: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: 620,
    height: '100%',
    opacity: 0.95,
  },
  heroContent: { gap: 6, zIndex: 2, maxWidth: 620 },
  heroKicker: { fontSize: 13, fontWeight: '600', color: '#D3E2F4' },
  heroTitle: { fontSize: 26, fontWeight: '800', color: '#FFFFFF', letterSpacing: -0.4 },
  heroTitlePhone: { fontSize: 21 },
  heroActionRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 14, marginTop: 6 },
  heroActionRowPhone: { gap: 10 },
  heroSteps: { fontSize: 13, fontWeight: '500', color: '#DCE8F7' },
  heroBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 36,
    paddingHorizontal: 16,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
  },
  heroBtnText: { fontSize: 13, fontWeight: '700', color: INK },
  dotsRow: { flexDirection: 'row', alignItems: 'center' },
  dotCircle: { width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  dotLightDone: { backgroundColor: '#FFFFFF' },
  dotLightOpen: { borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.75)', backgroundColor: 'transparent' },
  dotGreenDone: { backgroundColor: GREEN },
  dotGreenOpen: { borderWidth: 1.5, borderColor: '#B8C6D6', backgroundColor: '#FFFFFF' },
  dotLine: { width: 22, height: 2 },
  dotLineLight: { backgroundColor: 'rgba(255,255,255,0.65)' },
  dotLineGreen: { backgroundColor: GREEN },
  dotLineMuted: { backgroundColor: '#CBD6E2' },
  mainGrid: { gap: 16 },
  mainGridDesktop: { flexDirection: 'row', alignItems: 'flex-start' },
  listCol: { flex: 1.5, minWidth: 0 },
  projCol: { flex: 1, minWidth: 0 },
  card: {
    padding: 18,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: BORDER,
  },
  cardHeadRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 14 },
  cardHeading: { fontSize: 18, fontWeight: '800', color: INK, letterSpacing: -0.2 },
  headLink: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  headLinkText: { fontSize: 13.5, fontWeight: '700', color: NAVY },
  tabsScroll: { borderBottomWidth: 1, borderBottomColor: '#E8EFF6', paddingBottom: 12, marginBottom: 4 },
  tabsRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  tabPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: 'transparent',
  },
  tabPillActive: { backgroundColor: NAVY },
  tabText: { fontSize: 13.5, fontWeight: '600', color: BODY },
  tabTextActive: { color: '#FFFFFF', fontWeight: '700' },
  emptyWrap: { paddingVertical: 20 },
  rowsWrap: { marginTop: 2 },
  assignRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 13 },
  rowDivider: { borderTopWidth: 1, borderTopColor: '#EDF2F7' },
  iconTile: { width: 40, height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  assignInfo: { flex: 1, gap: 2, minWidth: 0 },
  assignTitle: { fontSize: 14.5, fontWeight: '700', color: INK },
  assignSubject: { fontSize: 12.5, color: BODY },
  dueCol: { flexDirection: 'row', alignItems: 'center', gap: 6, width: 146 },
  dueInlinePhone: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 },
  dueDateText: { fontSize: 12.5, color: BODY, fontWeight: '500' },
  assignRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  badgePill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 99 },
  pillAmber: { backgroundColor: AMBER_SOFT },
  pillGreen: { backgroundColor: GREEN_SOFT },
  badgeText: { fontSize: 12, fontWeight: '700' },
  pillAmberText: { color: AMBER_TEXT },
  pillGreenText: { color: GREEN_TEXT },
  projList: { gap: 0 },
  projRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12 },
  projThumbWrap: { width: 136, height: 88, borderRadius: 10, overflow: 'hidden', backgroundColor: '#EDF2F7' },
  projThumbWrapPhone: { width: 96, height: 68 },
  projThumb: { width: '100%', height: '100%' },
  projThumbFallback: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: BLUE_SOFT },
  projBody: { flex: 1, gap: 5, minWidth: 0 },
  projTitle: { fontSize: 14.5, fontWeight: '800', color: INK },
  teamPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: '#EDF2F8',
  },
  teamPillText: { fontSize: 11.5, fontWeight: '700', color: BODY },
  projMilestones: { fontSize: 12, color: BODY, fontWeight: '500' },
  subjectsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  subjectCard: {
    padding: 14,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: '#FAFBFD',
    gap: 10,
  },
  subjectTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  subjectName: { fontSize: 14.5, fontWeight: '700', color: INK },
  subjectSub: { fontSize: 12, color: MUTED, marginTop: 1 },
  subjectBottom: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingTop: 6, borderTopWidth: 1, borderTopColor: '#EDF2F7' },
  subjectStat: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  subjectStatText: { fontSize: 12, color: BODY, fontWeight: '500' },
  setupBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 20,
    paddingVertical: 10,
    backgroundColor: BLUE_SOFT,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  setupText: { flex: 1, fontSize: 13, color: INK },
});
