import { type Href, router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image, type Picture } from '@/components/picture';
import { PageScroll } from '@/components/shell/PageScroll';
import { Button, EmptyState, ErrorText, Loading } from '@/components/ui';
import { useLearnerWork } from '@/features/learner/assignments/work-api';
import type { WorkRow, WorkState } from '@/features/learner/assignments/work-data';
import { learnerAssetSource, useLearnerProjectBoard } from '@/features/learner/records-api';
import { projectLine, teamBadge } from '@/features/learner/subjects/project';
import { useLearnerProjects } from '@/features/learner/subjects/project-api';
import { useSubjectLibrary } from '@/features/learner/subjects/subjects-api';
import { PAGE_TITLE } from '@/lib/fonts/type';
import type { IconName } from '@/lib/icons';
import { mockData } from '@/lib/mock';

const NAVY = '#1E3E66';
const INK = '#111E32';
const BODY = '#4A5E75';
const MUTED = '#6A7E95';
const BORDER = '#E4EBF2';
const PAGE_BG = '#F6F8FB';
const TEAL = '#1F8A68';
const TEAL_SOFT = '#E8F5F0';
const TEAL_TEXT = '#16684C';
const BLUE_SOFT = '#EAF1FA';
const AMBER_SOFT = '#FEF3E1';
const AMBER_TEXT = '#9A5D12';

type FilterKey = WorkState | 'all';

const FILTERS: readonly { value: FilterKey; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'due', label: 'Due soon' },
  { value: 'draft', label: 'Offline drafts' },
  { value: 'submitted', label: 'Submitted' },
  { value: 'graded', label: 'Marked' },
];

const BADGE_LABEL: Record<WorkState, string> = {
  due: 'Due',
  draft: 'Draft',
  submitted: 'Submitted',
  graded: 'Marked',
};

function subjectVisual(subject: string): { icon: IconName; bg: string; color: string } {
  const low = subject.toLowerCase();
  if (low.includes('math')) return { icon: 'calculator', bg: TEAL_SOFT, color: TEAL_TEXT };
  if (low.includes('bio')) return { icon: 'leaf', bg: BLUE_SOFT, color: NAVY };
  if (low.includes('eng')) return { icon: 'book', bg: TEAL_SOFT, color: TEAL_TEXT };
  if (low.includes('geo')) return { icon: 'globe', bg: BLUE_SOFT, color: NAVY };
  if (low.includes('phy')) return { icon: 'atom', bg: TEAL_SOFT, color: TEAL_TEXT };
  if (low.includes('chem')) return { icon: 'flask', bg: BLUE_SOFT, color: NAVY };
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
  readonly sub: string;
  readonly progress: number;
  readonly photo: Picture;
  readonly badgeLabel?: string;
  readonly onPress: () => void;
}

function UpNextBanner({
  item,
  diagram,
  isPhone,
}: {
  item: WorkRow;
  diagram?: Picture;
  isPhone: boolean;
}) {
  const subj = extractSubjectName(item.subject);
  const dueUpper = item.due.toUpperCase();
  const isGarden = item.title.toLowerCase().includes('school garden');
  const progressPct = item.state === 'submitted' || item.state === 'graded' ? 100 : item.state === 'draft' || isGarden ? 75 : 25;
  const stepText =
    item.state === 'submitted'
      ? 'Submitted · Awaiting marking'
      : item.state === 'graded'
        ? `Marked · ${item.score ?? 0}/${item.max}`
        : isGarden
          ? '3 of 4 steps complete'
          : item.state === 'draft'
            ? 'Draft saved offline'
            : 'Ready to start';

  return (
    <View style={[styles.hero, isPhone && styles.heroPhone]}>
      <View style={styles.heroLeft}>
        <Text style={styles.heroKicker}>{`UP NEXT   /   ${dueUpper}`}</Text>
        <Text style={[styles.heroTitle, isPhone && styles.heroTitlePhone]} numberOfLines={2}>
          {item.title}
        </Text>
        <Text style={styles.heroSub}>{`${subj}   ·   ${stepText}`}</Text>
        <View style={styles.heroTrack}>
          <View style={[styles.heroFill, { width: `${progressPct}%` }]} />
        </View>
        {isPhone ? (
          <Pressable style={styles.heroBtnPhone} onPress={() => openAssignment(item)} accessibilityRole="button">
            <Icon name="arrowRight" size={14} color={INK} />
            <Text style={styles.heroBtnText}>Resume work</Text>
          </Pressable>
        ) : null}
      </View>

      {!isPhone && diagram ? (
        <View style={styles.heroDiagramBox}>
          <Image
            source={diagram}
            style={styles.heroDiagramImg}
            contentFit="contain"
            accessibilityLabel={`${item.title} preview diagram`}
          />
        </View>
      ) : null}

      {!isPhone ? (
        <Pressable style={styles.heroBtn} onPress={() => openAssignment(item)} accessibilityRole="button">
          <Icon name="arrowRight" size={14} color={INK} />
          <Text style={styles.heroBtnText}>Resume work</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function ProjectWorkCard({ items, isPhone, isTablet }: { items: readonly ProjectCardItem[]; isPhone: boolean; isTablet: boolean }) {
  if (items.length === 0) return null;
  return (
    <View style={styles.card}>
      <Text style={styles.cardHeading}>Project work</Text>
      <View style={styles.projList}>
        {items.slice(0, 3).map((p, idx) => (
          <Pressable
            key={p.id}
            style={[styles.projRow, idx > 0 && styles.rowDivider]}
            onPress={p.onPress}
            accessibilityRole="button"
            accessibilityLabel={p.title}>
            <View style={[styles.projThumbWrap, isTablet && styles.projThumbWrapTablet, isPhone && styles.projThumbWrapPhone]}>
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
              <Text style={styles.projSub} numberOfLines={1}>
                {p.sub}
              </Text>
              {p.badgeLabel ? <Text style={styles.projBadgeMeta}>{p.badgeLabel}</Text> : null}
              <View style={styles.projTrack}>
                <View style={[styles.projFill, { width: `${Math.max(8, Math.min(100, Math.round(p.progress * 100)))}%` }]} />
              </View>
            </View>
            <Icon name="chevronRight" size={16} color={MUTED} />
          </Pressable>
        ))}
      </View>
      <Pressable
        style={styles.allProjBtn}
        onPress={() => router.push('/learn/projects' as Href)}
        accessibilityRole="button">
        <Icon name="arrowRight" size={14} color={INK} />
        <Text style={styles.allProjBtnText}>All projects</Text>
      </Pressable>
    </View>
  );
}

interface SubjectCardItem {
  readonly key: string;
  readonly name: string;
  readonly detail: string;
  readonly onPress: () => void;
}

function SubjectsSection({ items, isDesktop, isPhone }: { items: readonly SubjectCardItem[]; isDesktop: boolean; isPhone: boolean }) {
  if (items.length === 0) return null;
  const cols = isDesktop ? 4 : isPhone ? 1 : 2;
  const cardWidth = cols === 4 ? '23.6%' : cols === 2 ? '48.6%' : '100%';

  return (
    <View style={styles.subjectsSection}>
      <View style={[styles.subjectsHead, isPhone && styles.subjectsHeadPhone]}>
        <Text style={styles.sectionHeading}>Activities & exercises in your subjects</Text>
        <Pressable
          style={styles.outlineBtn}
          onPress={() => router.push('/learn/subjects' as Href)}
          accessibilityRole="button">
          <Text style={styles.outlineBtnText}>Subject library</Text>
        </Pressable>
      </View>
      <View style={styles.subjectsGrid}>
        {items.map((sub) => {
          const vis = subjectVisual(sub.name);
          return (
            <Pressable
              key={sub.key}
              style={[styles.subjectCard, { width: cardWidth as unknown as number }]}
              onPress={sub.onPress}
              accessibilityRole="button">
              <View style={[styles.iconTile, { backgroundColor: BLUE_SOFT }]}>
                <Icon name={vis.icon} size={17} color={NAVY} />
              </View>
              <View style={styles.flex}>
                <Text style={styles.subjectName} numberOfLines={1}>
                  {sub.name}
                </Text>
                <Text style={styles.subjectDetail} numberOfLines={1}>
                  {sub.detail}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function AssignmentsHub({
  rows,
  projects,
  subjects,
  heroDiagram,
  loading,
  errorMessage,
}: {
  rows: readonly WorkRow[];
  projects: readonly ProjectCardItem[];
  subjects: readonly SubjectCardItem[];
  heroDiagram?: Picture;
  loading?: boolean;
  errorMessage?: string;
}) {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 1020;
  const isPhone = width < 640;
  const isTablet = !isDesktop && !isPhone;

  const [filter, setFilter] = useState<FilterKey>('all');
  const [searchOpen, setSearchOpen] = useState(false);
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
        {/* Header Row */}
        <View style={styles.topRow}>
          <Text style={[styles.pageTitle, isPhone && styles.pageTitlePhone]} {...PAGE_TITLE}>
            Assignments
          </Text>
          <View style={styles.topActions}>
            <Pressable
              style={[styles.topActionBtn, searchOpen && styles.topActionBtnActive]}
              onPress={() => {
                setSearchOpen((v) => !v);
                if (searchOpen) setQuery('');
              }}
              accessibilityRole="button"
              accessibilityLabel="Search assignments">
              <Icon name="search" size={14} color={INK} />
              <Text style={styles.topActionText}>Search</Text>
            </Pressable>
            <Pressable
              style={[styles.topActionBtn, (filterOpen || subjectFilter !== 'All') && styles.topActionBtnActive]}
              onPress={() => setFilterOpen((v) => !v)}
              accessibilityRole="button"
              accessibilityLabel="Filter assignments">
              <Icon name="filter" size={14} color={INK} />
              <Text style={styles.topActionText}>{subjectFilter === 'All' ? 'Filter' : subjectFilter}</Text>
            </Pressable>
          </View>
        </View>

        {searchOpen ? (
          <View style={styles.searchBar}>
            <Icon name="search" size={15} color={MUTED} />
            <TextInput
              style={styles.searchInput}
              value={query}
              onChangeText={setQuery}
              placeholder="Search assignments by title, subject or topic..."
              placeholderTextColor={MUTED}
              autoFocus
              accessibilityLabel="Search assignments input"
            />
            {query ? (
              <Pressable onPress={() => setQuery('')} accessibilityRole="button" accessibilityLabel="Clear search">
                <Icon name="close" size={15} color={MUTED} />
              </Pressable>
            ) : null}
          </View>
        ) : null}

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

        {/* UP NEXT Hero Banner */}
        {upNext ? <UpNextBanner item={upNext} diagram={heroDiagram} isPhone={isPhone} /> : null}

        {/* Main 2-Column Content (Assignments List + Project Work) */}
        <View style={[styles.mainGrid, isDesktop && styles.mainGridDesktop]}>
          <View style={[styles.card, isDesktop && styles.listCol]}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.tabsScroll}
              contentContainerStyle={[styles.tabsRow, isPhone && styles.tabsRowPhone]}
              accessibilityRole="tablist">
              {FILTERS.map((f) => {
                const active = filter === f.value;
                const label = f.value === 'all' ? `${f.label} ${rows.length}` : f.label;
                return (
                  <Pressable
                    key={f.value}
                    style={[styles.tabBtn, active && styles.tabBtnActive]}
                    onPress={() => setFilter(f.value)}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}>
                    <Text style={[styles.tabText, isPhone && styles.tabTextPhone, active && styles.tabTextActive]}>
                      {label}
                    </Text>
                    {active ? <View style={styles.tabLine} /> : null}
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
                  const isGreen = w.state === 'submitted' || w.state === 'graded';
                  const pillLabel = w.state === 'graded' && w.score !== undefined ? `${w.score}/${w.max}` : BADGE_LABEL[w.state];
                  return (
                    <Pressable
                      key={w.id}
                      style={[styles.assignRow, idx > 0 && styles.rowDivider]}
                      onPress={() => openAssignment(w)}
                      accessibilityRole="button"
                      accessibilityLabel={w.title}>
                      <View style={[styles.iconTile, { backgroundColor: vis.bg }]}>
                        <Icon name={vis.icon} size={17} color={vis.color} />
                      </View>
                      <View style={styles.assignInfo}>
                        <Text style={styles.assignTitle} numberOfLines={1}>
                          {w.title}
                        </Text>
                        <Text style={styles.assignSubject} numberOfLines={2}>
                          {w.subject}
                        </Text>
                        <Text style={styles.assignDue}>{w.due}</Text>
                      </View>
                      <View style={styles.assignRight}>
                        <View style={[styles.statusPill, isGreen ? styles.pillGreen : styles.pillAmber]}>
                          <Text style={[styles.statusPillText, isGreen ? styles.pillGreenText : styles.pillAmberText]}>
                            {pillLabel}
                          </Text>
                        </View>
                        <Icon name="chevronRight" size={16} color={MUTED} />
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </View>

          {projects.length > 0 ? (
            <View style={isDesktop ? styles.projCol : undefined}>
              <ProjectWorkCard items={projects} isPhone={isPhone} isTablet={isTablet} />
            </View>
          ) : null}
        </View>

        {/* Bottom Subjects Grid */}
        <SubjectsSection items={subjects} isDesktop={isDesktop} isPhone={isPhone} />
      </View>
    </PageScroll>
  );
}

/** The live Assignments Hub backed by Go APIs (/learner/work, /learner/projects, /learner/project-board, /learner/subjects). */
function LiveAssignments() {
  const work = useLearnerWork();
  const subjectProjects = useLearnerProjects();
  const projectBoard = useLearnerProjectBoard();
  const library = useSubjectLibrary();

  const projects = useMemo<ProjectCardItem[]>(() => {
    const subjRows = subjectProjects.data ?? [];
    if (subjRows.length > 0) {
      return subjRows.slice(0, 3).map((p) => {
        const badge = teamBadge(p.team_status);
        const total = Math.max(1, p.milestones || 4);
        const done = Math.min(total, p.handed_in || 0);
        return {
          id: `${p.subject_key}-${p.id}`,
          title: p.title,
          sub: `${p.subject_name} · ${projectLine(p)}`,
          progress: done / total,
          photo: learnerAssetSource('/api/v1/site/assets/learner/project-school-nursery.jpg'),
          badgeLabel: badge?.label,
          onPress: () =>
            router.push({
              pathname: '/learn/subjects/[key]',
              params: { key: p.subject_key, tab: 'projects', project: String(p.id) },
            }),
        };
      });
    }
    const boardRows = projectBoard.data?.projects ?? [];
    return boardRows.slice(0, 3).map((p) => {
      const done = p.milestones_done ?? Math.round((p.progress || 0) * 4);
      const total = p.milestones_total || 4;
      const teamPrefix = p.team ? `${p.team} · ` : '';
      return {
        id: p.id,
        title: p.title,
        sub: `${teamPrefix}${done} of ${total} milestones`,
        progress: p.progress || done / Math.max(1, total),
        photo: learnerAssetSource(p.thumb),
        onPress: () => router.push('/learn/projects' as Href),
      };
    });
  }, [subjectProjects.data, projectBoard.data]);

  const subjects = useMemo<SubjectCardItem[]>(() => {
    const list = library.data?.subjects ?? [];
    return list.map((sub) => ({
      key: sub.key,
      name: sub.name,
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
        heroDiagram={learnerAssetSource('/api/v1/site/assets/learner/work-garden-diagram.png')}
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
      m.learner.projectsPage.projects.slice(0, 3).map((p) => {
        const done = p.milestonesDone ?? Math.round(p.progress * 4);
        const total = p.milestonesTotal ?? 4;
        return {
          id: p.id,
          title: p.title,
          sub: `${p.team ? `${p.team} · ` : ''}${done} of ${total} milestones`,
          progress: p.progress,
          photo: p.thumb,
          onPress: () => router.push('/learn/projects' as Href),
        };
      }),
    [m],
  );
  const subjects: SubjectCardItem[] = [
    { key: 'maths', name: 'Mathematics', detail: 'S3 · 14 topics · 46 resources', onPress: () => router.push('/learn/subjects' as Href) },
    { key: 'bio', name: 'Biology', detail: 'S3 · 13 topics · 41 resources', onPress: () => router.push('/learn/subjects' as Href) },
    { key: 'eng', name: 'English', detail: 'S3 · 12 topics · 36 resources', onPress: () => router.push('/learn/subjects' as Href) },
    { key: 'geo', name: 'Geography', detail: 'S3 · 11 topics · 31 resources', onPress: () => router.push('/learn/subjects' as Href) },
  ];

  return (
    <AssignmentsHub
      rows={m.learner.assignments as readonly WorkRow[]}
      projects={projects}
      subjects={subjects}
      heroDiagram={m.learner.assignmentWork.diagram}
    />
  );
}

/** Learner Assignments Hub (approved Maple-Assignments Screen 1 across 1440 / 834 / 390px). */
export default function AssignmentsScreen() {
  const design = useMemo(() => mockData() != null, []);
  return design ? <DesignAssignments /> : <LiveAssignments />;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  page: { flex: 1, backgroundColor: PAGE_BG },
  scroll: { alignItems: 'center', paddingVertical: 20, paddingHorizontal: 24, paddingBottom: 48 },
  scrollPhone: { paddingVertical: 14, paddingHorizontal: 14, paddingBottom: 36 },
  container: { width: '100%', maxWidth: 1240, gap: 18 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  pageTitle: { fontSize: 27, fontWeight: '800', color: INK, letterSpacing: -0.5 },
  pageTitlePhone: { fontSize: 23 },
  topActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  topActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#D6E0EC',
    backgroundColor: '#FFFFFF',
  },
  topActionBtnActive: { borderColor: NAVY, backgroundColor: '#EEF4FA' },
  topActionText: { fontSize: 13, fontWeight: '600', color: INK },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 42,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#C5D5E8',
    backgroundColor: '#FFFFFF',
  },
  searchInput: { flex: 1, fontSize: 13.5, color: INK },
  subjectFilterBar: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  filterPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: '#D6E0EC',
    backgroundColor: '#FFFFFF',
  },
  filterPillActive: { backgroundColor: NAVY, borderColor: NAVY },
  filterPillText: { fontSize: 12.5, fontWeight: '600', color: BODY },
  filterPillTextActive: { color: '#FFFFFF' },
  hero: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 22,
    paddingHorizontal: 26,
    paddingVertical: 22,
    borderRadius: 15,
    backgroundColor: NAVY,
  },
  heroPhone: { flexDirection: 'column', alignItems: 'stretch', padding: 20, gap: 12 },
  heroLeft: { flex: 1, gap: 6 },
  heroKicker: { fontSize: 11, fontWeight: '700', letterSpacing: 0.9, color: '#A9C0DC' },
  heroTitle: { fontSize: 24, fontWeight: '800', color: '#FFFFFF', letterSpacing: -0.4 },
  heroTitlePhone: { fontSize: 21 },
  heroSub: { fontSize: 13.5, color: '#D4E1F0', fontWeight: '500', marginTop: 2 },
  heroTrack: {
    marginTop: 8,
    maxWidth: 320,
    height: 5,
    borderRadius: 99,
    backgroundColor: 'rgba(255,255,255,0.22)',
    overflow: 'hidden',
  },
  heroFill: { height: '100%', borderRadius: 99, backgroundColor: TEAL },
  heroDiagramBox: {
    width: 196,
    height: 104,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    padding: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroDiagramImg: { width: '100%', height: '100%' },
  heroBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 40,
    paddingHorizontal: 18,
    borderRadius: 9,
    backgroundColor: '#FFFFFF',
  },
  heroBtnPhone: {
    marginTop: 10,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 38,
    paddingHorizontal: 16,
    borderRadius: 9,
    backgroundColor: '#FFFFFF',
  },
  heroBtnText: { fontSize: 13.5, fontWeight: '700', color: INK },
  mainGrid: { gap: 18 },
  mainGridDesktop: { flexDirection: 'row', alignItems: 'flex-start' },
  listCol: { flex: 1.55, minWidth: 0 },
  projCol: { flex: 1, minWidth: 0 },
  card: {
    padding: 20,
    borderRadius: 15,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: BORDER,
  },
  cardHeading: { fontSize: 17, fontWeight: '800', color: INK, letterSpacing: -0.2, marginBottom: 14 },
  tabsScroll: {
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
    marginBottom: 4,
  },
  tabsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
  },
  tabsRowPhone: { gap: 14 },
  tabBtn: { paddingBottom: 11, position: 'relative' },
  tabBtnActive: {},
  tabText: { fontSize: 13.5, fontWeight: '600', color: MUTED },
  tabTextPhone: { fontSize: 12.5 },
  tabTextActive: { color: INK, fontWeight: '700' },
  tabLine: { position: 'absolute', left: 0, right: 0, bottom: -1, height: 2.5, backgroundColor: NAVY, borderRadius: 2 },
  emptyWrap: { paddingVertical: 20 },
  rowsWrap: { marginTop: 4 },
  assignRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 14,
  },
  rowDivider: { borderTopWidth: 1, borderTopColor: '#EDF2F7' },
  iconTile: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  assignInfo: { flex: 1, gap: 2, minWidth: 0 },
  assignTitle: { fontSize: 14.5, fontWeight: '700', color: INK },
  assignSubject: { fontSize: 12.5, color: BODY },
  assignDue: { fontSize: 12, color: MUTED, marginTop: 1 },
  assignRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  statusPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 7 },
  pillAmber: { backgroundColor: AMBER_SOFT },
  pillGreen: { backgroundColor: TEAL_SOFT },
  statusPillText: { fontSize: 12, fontWeight: '700' },
  pillAmberText: { color: AMBER_TEXT },
  pillGreenText: { color: TEAL_TEXT },
  projList: { gap: 0 },
  projRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 13 },
  projThumbWrap: { width: 108, height: 64, borderRadius: 9, overflow: 'hidden', backgroundColor: '#EDF2F7' },
  projThumbWrapTablet: { width: 132, height: 68 },
  projThumbWrapPhone: { width: 88, height: 58 },
  projThumb: { width: '100%', height: '100%' },
  projThumbFallback: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: BLUE_SOFT },
  projBody: { flex: 1, gap: 3, minWidth: 0 },
  projTitle: { fontSize: 14, fontWeight: '700', color: INK },
  projSub: { fontSize: 12, color: MUTED },
  projBadgeMeta: { fontSize: 11.5, fontWeight: '600', color: TEAL_TEXT },
  projTrack: { marginTop: 5, height: 4.5, borderRadius: 99, backgroundColor: '#E6EDF5', overflow: 'hidden' },
  projFill: { height: '100%', borderRadius: 99, backgroundColor: TEAL },
  allProjBtn: {
    marginTop: 10,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#D6E0EC',
    backgroundColor: '#FFFFFF',
  },
  allProjBtnText: { fontSize: 13, fontWeight: '600', color: INK },
  subjectsSection: { gap: 12, marginTop: 4 },
  subjectsHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  subjectsHeadPhone: { flexDirection: 'column', alignItems: 'flex-start', gap: 10 },
  sectionHeading: { fontSize: 17, fontWeight: '800', color: INK, letterSpacing: -0.2 },
  outlineBtn: {
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#D6E0EC',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  outlineBtnText: { fontSize: 13, fontWeight: '600', color: INK },
  subjectsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  subjectCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: BORDER,
  },
  subjectName: { fontSize: 14, fontWeight: '700', color: INK },
  subjectDetail: { fontSize: 12, color: MUTED, marginTop: 2 },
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
