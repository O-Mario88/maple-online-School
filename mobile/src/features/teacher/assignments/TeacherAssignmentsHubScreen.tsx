/**
 * Unified Teacher Assignments Hub (/teach/assignments).
 * Combines:
 *   - All Assignments (KPIs, search, filters, 3-column aligned card grid)
 *   - Marking / Speed-Grader (embedded 3-column rubric grading workspace)
 *   - Activities of Integration & Project Work marking tabs (on live API builds)
 *   - Floating Create Assignment Modal triggered via the "Create Assignment" button.
 */
import { type Href, router, useLocalSearchParams } from 'expo-router';
import { type ComponentRef, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { ScrollHost } from '@/components/shell/bring-into-view';
import { PageScroll } from '@/components/shell/PageScroll';
import {
  Badge,
  Button,
  EmptyState,
  ErrorText,
  Loading,
  Tap,
  Type,
  useShell,
  useStandardPage,
} from '@/components/ui';
import { useOpenTabInView } from '@/components/ui/open-tab-in-view';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { Panel } from '@/features/learner/home/DashboardKit';
import { ActivityMarking } from '@/features/teacher/activities/ActivityMarking';
import { useWaitingActivityWork } from '@/features/teacher/activities/activities-api';
import { ExerciseOverview } from '@/features/teacher/activities/ExerciseOverview';
import { useStaffExercises } from '@/features/teacher/activities/exercises-api';
import { ProjectMarking } from '@/features/teacher/activities/ProjectMarking';
import { useWaitingTeams } from '@/features/teacher/activities/projects-api';
import { useTeacherGradingApi } from '@/features/teacher/grading/grading-api';
import {
  LiveTeacherGradingScreen,
  SampleTeacherGradingScreen,
} from '@/features/teacher/grading/TeacherGradingScreen';
import { useResultsHere } from '@/features/teacher/results/results-place';
import { WorkResults } from '@/features/teacher/results/WorkResults';
import { PAGE_GUTTER, PAGE_MAX_WIDTH } from '@/lib/layout';
import type { Submitted } from '@/lib/api/use-submit';
import { useMyAssignments } from '@/lib/learning/queries';
import { PAGE_TITLE } from '@/lib/fonts/type';
import { countOf } from '@/lib/plural';
import type { AssignmentBuilder } from '@/mock/teacher-assignment-new';
import type { SpeedGrader } from '@/mock/teacher-speed-grader';

import { type AssessmentWithConfig, type SavedAssignment, useAssignmentClasses, useEndAssignment, useSaveTeacherAssignment } from './assignment-builder-api';
import {
  apiTypeForFormat,
  type AssessmentType,
  type AssignableClass,
  type AssignmentAttachment,
  dueInDays,
  type CreateAssignmentPayload,
  curriculumAlignmentLabel,
  formatDueSummary,
  formatOptionByKey,
  generateRubricFor,
  learnersReached,
  parseBuilderConfig,
  type RecentAssignmentItem,
} from './assignment-builder-data';
import { type CreateAssignmentDraftSeed, CreateAssignmentModal } from './CreateAssignmentModal';
import { type EndAssignment, EndWork } from './EndWork';

export type AssignmentsHubTab = 'assignments' | 'marking' | 'activities' | 'projects' | 'exercises';
/** A past paper is set, changed and copied on the activity form. */
const paperForm = (as: 'assignment' | 'copy', id: number) => ({ pathname: '/teach/assignments/new', params: { type: 'past_paper', [as]: String(id) } }) as Href;

const standingOf = (a: RecentAssignmentItem) => (a.isPublished ? 'set' : a.isWithdrawn ? 'withdrawn' : 'draft');
const STANDINGS = {
  set: { label: 'Published', tone: 'good' },
  withdrawn: { label: 'Withdrawn', tone: 'neutral' },
  draft: { label: 'Draft', tone: 'warning' },
} as const;

type StatusFilter = 'all' | 'published' | 'draft';

const NO_CLASSES: readonly AssignableClass[] = [];

/** How many learners the design's sample shows in each class it lists. */
const SAMPLE_LEARNERS = [32, 28, 24] as const;
const SAMPLE_ID_STEP = 100;

/** A sample class: its line is "Term 3 • 32 students", and no sample learner is in two classes. */
function sampleClass(c: AssignmentBuilder['classes'][number], i: number): AssignableClass {
  const count = SAMPLE_LEARNERS[i] ?? SAMPLE_LEARNERS[SAMPLE_LEARNERS.length - 1];
  return {
    kind: 'space',
    id: i + 1,
    title: c.title,
    detail: c.subtitle.split(' • ')[0],
    learnerIds: Array.from({ length: count }, (_, n) => i * SAMPLE_ID_STEP + n + 1),
  };
}

const classesFor = (classes: readonly AssignableClass[], payload: CreateAssignmentPayload) =>
  classes.filter((c) => payload.builder_config.class_ids.includes(c.id));

function toAssignmentItem(a: AssessmentWithConfig): RecentAssignmentItem {
  const cfg = parseBuilderConfig(a.builder_config);
  return {
    id: a.id,
    title: a.title,
    instructions: a.instructions,
    maxScore: Math.round(Number(a.max_score) || 100),
    isPublished: a.is_published,
    isWithdrawn: a.withdrawn_at !== null,
    type: a.type,
    config: cfg,
    modelAnswer: a.model_answer,
    timeLimit: a.time_limit_minutes,
    originality: a.originality_check,
    peerReview: a.peer_review,
    dueAt: a.due_at ?? null,
    format: cfg.format ?? (a.type === 'quiz' ? 'quiz' : 'homework'),
    requireViva: Boolean(cfg.require_viva),
    rubricCount: Array.isArray(cfg.rubric) ? cfg.rubric.length : 0,
    curriculum: cfg.curriculum,
    isPaper: a.paper !== null,
  };
}

export function LiveTeacherAssignmentsHubScreen({
  initialTab = 'assignments',
  initialCreateOpen = false,
  initialAssignmentId,
}: {
  initialTab?: AssignmentsHubTab;
  initialCreateOpen?: boolean;
  initialAssignmentId?: number;
}) {
  const params = useLocalSearchParams<{ tab?: string; create?: string; assignmentId?: string }>();
  const resolvedInitialTab: AssignmentsHubTab =
    params.tab === 'marking'
      ? 'marking'
      : params.tab === 'activities'
        ? 'activities'
        : params.tab === 'projects'
          ? 'projects'
          : params.tab === 'exercises'
            ? 'exercises'
            : initialTab;
  const resolvedAssignmentId = useMemo(() => {
    if (initialAssignmentId && initialAssignmentId > 0) return initialAssignmentId;
    const n = Number(params.assignmentId);
    return Number.isInteger(n) && n > 0 ? n : undefined;
  }, [initialAssignmentId, params.assignmentId]);

  const assignmentsQuery = useMyAssignments();
  const gradingQuery = useTeacherGradingApi(resolvedAssignmentId);
  const classesQuery = useAssignmentClasses();
  const activityWork = useWaitingActivityWork();
  const teams = useWaitingTeams();
  const exercises = useStaffExercises();
  const save = useSaveTeacherAssignment();
  const end = useEndAssignment();
  const results = useResultsHere();

  const items = useMemo<RecentAssignmentItem[]>(
    () => ((assignmentsQuery.data ?? []) as AssessmentWithConfig[]).map(toAssignmentItem),
    [assignmentsQuery.data],
  );

  return (
    <AssignmentsHubBoard
      initialTab={resolvedInitialTab}
      initialCreateOpen={initialCreateOpen || params.create === '1'}
      initialAssignmentId={resolvedAssignmentId}
      showActivityTabs
      assignments={items}
      assignmentsLoading={assignmentsQuery.isPending && !assignmentsQuery.data}
      assignmentsError={assignmentsQuery.isError && !assignmentsQuery.data ? assignmentsQuery.error.message : null}
      onRetryAssignments={() => void assignmentsQuery.refetch()}
      toGradeCount={gradingQuery.data?.counts.waiting ?? 0}
      activitiesWaiting={activityWork.data?.length ?? 0}
      projectsWaiting={teams.data?.length ?? 0}
      exercisesCount={exercises.data?.length ?? 0}
      classes={classesQuery.data ?? NO_CLASSES}
      classesLoading={classesQuery.isPending && !classesQuery.data}
      classesError={classesQuery.isError && !classesQuery.data ? classesQuery.error.message : null}
      libraryItems={null}
      createBusy={save.busy}
      onSaveAssignment={(work, id) => save.submit({ work, id })}
      end={end}
      results={results.work ? { work: results.work, onBack: results.close, onLeave: results.leave } : undefined}
      renderMarking={(assignmentId, onOpenCreate) => (
        <LiveTeacherGradingScreen
          embedded
          forcedAssignmentId={assignmentId}
          onOpenCreate={onOpenCreate}
        />
      )}
    />
  );
}

export function SampleTeacherAssignmentsHubScreen({
  builder,
  grader,
  initialTab = 'assignments',
  initialCreateOpen = false,
}: {
  builder: AssignmentBuilder;
  grader: SpeedGrader;
  initialTab?: AssignmentsHubTab;
  initialCreateOpen?: boolean;
}) {
  const params = useLocalSearchParams<{ tab?: string; create?: string }>();
  const resolvedInitialTab: AssignmentsHubTab =
    params.tab === 'marking' ? 'marking' : initialTab;

  const classes = useMemo<AssignableClass[]>(() => builder.classes.map(sampleClass), [builder.classes]);

  const [items, setItems] = useState<RecentAssignmentItem[]>(() =>
    builder.assignments.map((a, idx) => ({
      id: builder.assignments.length - idx,
      title: a.title,
      instructions: a.instructions,
      maxScore: a.maxScore,
      isPublished: a.published,
      dueAt: dueInDays(a.dueInDays, a.dueTime),
      format: a.format,
      requireViva: a.requireViva,
      rubricCount: a.rubricCount,
      config: { rubric: generateRubricFor(a.format, a.requireViva), class_ids: classes.slice(0, 2).map((c) => c.id) },
    })),
  );

  // The grader's set is one of the board's cards, so it falls due when the board says.
  const graderDue = useMemo(() => {
    const card = builder.assignments.find((a) => a.title === grader.title);
    return card ? dueInDays(card.dueInDays, card.dueTime) : undefined;
  }, [builder.assignments, grader.title]);

  const libraryItems = useMemo<AssignmentAttachment[]>(
    () => [
      { name: builder.attachment.filename, meta: builder.attachment.meta },
      { name: 'Trigonometry_Formula_Sheet.pdf', meta: 'Mathematics · PDF · 640 KB' },
      { name: 'UNEB_Science_Lab_Safety_Guide.pdf', meta: 'Science · PDF · 920 KB' },
    ],
    [builder.attachment.filename, builder.attachment.meta],
  );

  const toGradeCount = useMemo(
    () => grader.submissions.filter((s) => s.status !== 'Graded').length,
    [grader.submissions],
  );

  return (
    <AssignmentsHubBoard
      initialTab={resolvedInitialTab}
      initialCreateOpen={initialCreateOpen || params.create === '1'}
      showActivityTabs={false}
      assignments={items}
      assignmentsLoading={false}
      assignmentsError={null}
      onRetryAssignments={() => undefined}
      toGradeCount={toGradeCount}
      activitiesWaiting={0}
      projectsWaiting={0}
      exercisesCount={0}
      classes={classes}
      classesLoading={false}
      classesError={null}
      libraryItems={libraryItems}
      createBusy={false}
      end={{
        withdraw: async (id) => setItems((prev) => prev.map((a) => (a.id === id ? { ...a, isPublished: false, isWithdrawn: true } : a))),
        remove: async (id) => setItems((prev) => prev.filter((a) => a.id !== id)),
      }}
      onSaveAssignment={async (payload, saved) => {
        const id = saved ?? Date.now();
        setItems((prev) => {
          const now: RecentAssignmentItem = {
            id,
            title: payload.title,
            instructions: payload.instructions,
            maxScore: Number(payload.max_score) || 100,
            isPublished: payload.is_published,
            dueAt: payload.due_at ?? null,
            format: payload.builder_config.format,
            requireViva: payload.builder_config.require_viva,
            rubricCount: payload.builder_config.rubric.length,
            config: payload.builder_config,
            modelAnswer: payload.model_answer,
            timeLimit: payload.time_limit_minutes,
            originality: payload.originality_check,
            peerReview: payload.peer_review,
          };
          return saved ? prev.map((a) => (a.id === saved ? now : a)) : [now, ...prev];
        });
        return { status: 'done', value: { id, learnersReached: payload.is_published ? learnersReached(classesFor(classes, payload)) : null } };
      }}
      renderMarking={(_assignmentId, onOpenCreate) => (
        <SampleTeacherGradingScreen g={grader} dueAt={graderDue} embedded onOpenCreate={onOpenCreate} />
      )}
    />
  );
}

interface HubProps {
  initialTab: AssignmentsHubTab;
  initialCreateOpen: boolean;
  initialAssignmentId?: number;
  showActivityTabs: boolean;
  assignments: readonly RecentAssignmentItem[];
  assignmentsLoading: boolean;
  assignmentsError: string | null;
  onRetryAssignments: () => void;
  toGradeCount: number;
  activitiesWaiting: number;
  projectsWaiting: number;
  exercisesCount: number;
  classes: readonly AssignableClass[];
  classesLoading: boolean;
  classesError: string | null;
  libraryItems: readonly AssignmentAttachment[] | null;
  createBusy: boolean;
  onSaveAssignment: (payload: CreateAssignmentPayload, id?: number) => Promise<Submitted<SavedAssignment>>;
  end: EndAssignment;
  /** A piece of work's results, in place of the tab it is marked from; the real app only. */
  results?: { readonly work: string; readonly onBack: () => void; readonly onLeave: () => void };
  renderMarking: (assignmentId: number | undefined, onOpenCreate: () => void) => React.ReactNode;
}

function AssignmentsHubBoard({
  initialTab,
  initialCreateOpen,
  initialAssignmentId,
  showActivityTabs,
  assignments,
  assignmentsLoading,
  assignmentsError,
  onRetryAssignments,
  toGradeCount,
  activitiesWaiting,
  projectsWaiting,
  exercisesCount,
  classes,
  classesLoading,
  classesError,
  libraryItems,
  createBusy,
  onSaveAssignment,
  end,
  results,
  renderMarking,
}: HubProps) {
  const page = useStandardPage();
  const { wide } = useShell();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);

  const [activeTab, openTab] = useState<AssignmentsHubTab>(initialTab);
  const setActiveTab = (tab: AssignmentsHubTab) => {
    openTab(tab);
    results?.onLeave();
  };
  const shows = (tab: AssignmentsHubTab) => activeTab === tab && !results;
  const [strip, placed] = useOpenTabInView(activeTab);
  const [markingAssignmentId, setMarkingAssignmentId] = useState<number | undefined>(initialAssignmentId);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [query, setQuery] = useState('');

  const [createOpen, setCreateOpen] = useState(initialCreateOpen);
  const [createSeed, setCreateSeed] = useState<CreateAssignmentDraftSeed | undefined>(undefined);

  const publishedCount = useMemo(() => assignments.filter((a) => a.isPublished).length, [assignments]);
  const draftCount = useMemo(() => assignments.filter((a) => standingOf(a) === 'draft').length, [assignments]);
  const [ending, setEnding] = useState<RecentAssignmentItem | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return assignments.filter((a) => {
      if (statusFilter === 'published' && !a.isPublished) return false;
      if (statusFilter === 'draft' && standingOf(a) !== 'draft') return false;
      const currText = curriculumAlignmentLabel(a.curriculum) ?? '';
      if (q && !`${a.title} ${a.instructions} ${a.format} ${currText}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [assignments, query, statusFilter]);

  const cardRows = useMemo(() => {
    const size = wide ? 3 : 1;
    const rows: RecentAssignmentItem[][] = [];
    for (let i = 0; i < filtered.length; i += size) rows.push(filtered.slice(i, i + size));
    return rows;
  }, [filtered, wide]);

  const openFreshCreate = () => {
    setCreateSeed(undefined);
    setCreateOpen(true);
  };

  const openDuplicateCreate = (item: RecentAssignmentItem) => {
    if (item.isPaper) return router.push(paperForm('copy', item.id));
    setCreateSeed({
      title: `${item.title} (Copy)`,
      instructions: item.instructions,
      format: item.format,
      maxScore: item.maxScore,
      requireViva: item.requireViva,
    });
    setCreateOpen(true);
  };

  const openEdit = (item: RecentAssignmentItem) => {
    if (item.isPaper) return router.push(paperForm('assignment', item.id));
    const config = item.config ?? {};
    setCreateSeed({
      title: item.title,
      instructions: item.instructions,
      format: item.format,
      maxScore: item.maxScore,
      requireViva: item.requireViva,
      attachments: config.attachments,
      saved: { id: item.id, standing: standingOf(item), type: (item.type as AssessmentType | undefined) ?? apiTypeForFormat(item.format), dueAt: item.dueAt, config, modelAnswer: item.modelAnswer, timeLimit: item.timeLimit, originality: item.originality, peerReview: item.peerReview },
    });
    setCreateOpen(true);
  };

  const openInMarking = (assignmentId?: number) => {
    setMarkingAssignmentId(assignmentId);
    setActiveTab('marking');
  };

  // Assignments, activities and projects alike: the tabs below say how many of each.
  const allWaiting = toGradeCount + activitiesWaiting + projectsWaiting;

  const tabs: {
    id: AssignmentsHubTab;
    label: string;
    icon: 'clipboard' | 'check' | 'bulb' | 'target' | 'edit';
    count: number;
    tone: 'info' | 'warning' | 'neutral';
  }[] = [
    { id: 'assignments', label: 'All Assignments', icon: 'clipboard', count: assignments.length, tone: 'neutral' },
    { id: 'marking', label: 'Marking', icon: 'check', count: toGradeCount, tone: toGradeCount > 0 ? 'warning' : 'neutral' },
    ...(showActivityTabs
      ? [
          {
            id: 'activities' as const,
            label: 'Activities of Integration',
            icon: 'bulb' as const,
            count: activitiesWaiting,
            tone: (activitiesWaiting > 0 ? 'info' : 'neutral') as 'info' | 'neutral',
          },
          {
            id: 'projects' as const,
            label: 'Project Work',
            icon: 'target' as const,
            count: projectsWaiting,
            tone: (projectsWaiting > 0 ? 'info' : 'neutral') as 'info' | 'neutral',
          },
          {
            id: 'exercises' as const,
            label: 'Exercises',
            icon: 'edit' as const,
            count: exercisesCount,
            tone: (exercisesCount > 0 ? 'info' : 'neutral') as 'info' | 'neutral',
          },
        ]
      : []),
  ];

  const kpis = [
    {
      label: 'Total Assignments',
      value: String(assignments.length),
      icon: 'clipboard' as const,
      fg: Maple.blue,
      bg: Maple.blueSoft,
      onPress: () => setStatusFilter('all'),
    },
    {
      label: 'Published',
      value: String(publishedCount),
      icon: 'check' as const,
      fg: Maple.successText,
      bg: Maple.successSoft,
      onPress: () => setStatusFilter('published'),
    },
    {
      label: 'Saved Drafts',
      value: String(draftCount),
      icon: 'edit' as const,
      fg: Maple.warningText,
      bg: Maple.warningSoft,
      onPress: () => setStatusFilter('draft'),
    },
    {
      label: 'Waiting to Mark',
      value: String(allWaiting),
      icon: 'sparkle' as const,
      fg: Maple.error,
      bg: Maple.errorSoft,
      onPress: () => setActiveTab('marking'),
    },
  ];

  return (
    <ScrollHost.Provider value={scroll}>
      <PageScroll ref={scroll} style={styles.scroll} contentContainerStyle={[styles.container, page.box]}>
        {/* Unified Header Strip */}
        <View style={styles.headerRow}>
          <View style={styles.headerLeft}>
            <Text style={[page.title, styles.pageTitleBold]} {...PAGE_TITLE}>
              Assignments
            </Text>
            <Text style={[TypeScale.bodySecondary, styles.pageSub]}>
              {publishedCount} published · {countOf(draftCount, 'draft')} · {countOf(allWaiting, 'submission')} waiting to mark
            </Text>
          </View>
          <View style={styles.headerActions}>
            {activeTab !== 'marking' ? (
              <Button
                label={`Mark Queue${toGradeCount > 0 ? ` (${toGradeCount})` : ''}`}
                icon="check"
                variant="secondary"
                compact
                onPress={() => setActiveTab('marking')}
              />
            ) : null}
            <Button
              label="Create Assignment"
              icon="plus"
              compact
              onPress={openFreshCreate}
            />
          </View>
        </View>

        {/* Unified Tab Strip */}
        <Panel style={styles.tabPanel}>
          <ScrollView
            ref={strip}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.tabList}
            accessibilityRole="tablist">
            {tabs.map((t) => {
              const on = activeTab === t.id;
              return (
                <Tap
                  key={t.id}
                  role="tab"
                  selected={on}
                  onPress={() => setActiveTab(t.id)}
                  onLayout={placed(t.id)}
                  style={[styles.tabItem, on && styles.tabItemOn]}>
                  <Icon name={t.icon} size={14} color={on ? Maple.blue : Maple.muted} />
                  <Text style={[TypeScale.label, on ? styles.tabLabelOn : styles.tabLabelOff]}>{t.label}</Text>
                  {t.count > 0 ? <Badge label={String(t.count)} tone={on ? 'info' : t.tone} /> : null}
                </Tap>
              );
            })}
          </ScrollView>
        </Panel>

        {/* TAB 1: ALL ASSIGNMENTS */}
        {shows('assignments') ? (
          <>
            {/* 4-Tile Single-Row KPI Strip */}
            <View style={[styles.kpiRow, wide && styles.kpiRowWide]}>
              {kpis.map((k) => (
                <Tap
                  key={k.label}
                  onPress={k.onPress}
                  style={[styles.kpiCard, wide && styles.kpiCardWide]}>
                  <View style={[styles.kpiIcon, { backgroundColor: k.bg }]}>
                    <Icon name={k.icon} size={16} color={k.fg} />
                  </View>
                  <View style={styles.flexOne}>
                    <Text style={[TypeScale.sectionTitle, styles.kpiValueBold]} numberOfLines={1}>
                      {k.value}
                    </Text>
                    <Text style={[TypeScale.meta, styles.kpiLabelBold]} numberOfLines={1}>
                      {k.label}
                    </Text>
                  </View>
                </Tap>
              ))}
            </View>

            <Panel style={styles.listPanel}>
              {/* Toolbar: Status Filter Pills + Search */}
              <View style={styles.toolbarRow}>
                <View style={styles.filterPills} accessibilityRole="tablist">
                  {(
                    [
                      { key: 'all', label: `All (${assignments.length})` },
                      { key: 'published', label: `Published (${publishedCount})` },
                      { key: 'draft', label: `Drafts (${draftCount})` },
                    ] as const
                  ).map((f) => {
                    const on = statusFilter === f.key;
                    return (
                      <Tap
                        key={f.key}
                        role="tab"
                        selected={on}
                        label={f.label}
                        onPress={() => setStatusFilter(f.key)}
                        style={[styles.filterPill, on && styles.filterPillOn]}>
                        <Text style={[TypeScale.meta, on ? styles.pillTextOn : styles.pillTextOff]}>{f.label}</Text>
                      </Tap>
                    );
                  })}
                </View>

                <View style={styles.searchWrap}>
                  <Icon name="search" size={14} color={Maple.muted} />
                  <TextInput
                    value={query}
                    onChangeText={setQuery}
                    placeholder="Search assignments..."
                    placeholderTextColor={Maple.muted}
                    accessibilityLabel="Search assignments"
                    style={styles.searchInput}
                  />
                  {query ? (
                    <Tap label="Clear search" onPress={() => setQuery('')}>
                      <Icon name="close" size={13} color={Maple.muted} />
                    </Tap>
                  ) : null}
                </View>
              </View>

              {assignmentsLoading ? (
                <Loading label="Loading assignments" />
              ) : assignmentsError ? (
                <View style={styles.errorWrap}>
                  <ErrorText message={assignmentsError} />
                  <Button label="Try again" compact variant="secondary" onPress={onRetryAssignments} />
                </View>
              ) : filtered.length === 0 ? (
                <EmptyState
                  icon="clipboard"
                  title="No assignments match"
                  body="Create a new assignment with a standards-aligned rubric or adjust your filters."
                  action={<Button label="Create Assignment" icon="plus" compact onPress={openFreshCreate} />}
                />
              ) : (
                <View style={styles.cardsStack}>
                  {cardRows.map((row, rIdx) => (
                    <View key={rIdx} style={[styles.cardsRow, wide && styles.cardsRowWide]}>
                      {row.map((item) => {
                        const fmt = formatOptionByKey(item.format);
                        return (
                          <View key={item.id} style={styles.assignCard}>
                            <View style={styles.cardTop}>
                              <View style={styles.badgeRow}>
                                <Badge {...STANDINGS[standingOf(item)]} />
                                <Badge label={item.isPaper ? 'Past paper' : fmt.title} tone="info" />
                                {item.requireViva ? <Badge label="60s Viva" tone="neutral" /> : null}
                              </View>
                              {curriculumAlignmentLabel(item.curriculum) ? (
                                <Badge label={curriculumAlignmentLabel(item.curriculum) ?? ''} tone="good" />
                              ) : null}
                              <Text style={[TypeScale.cardTitle, styles.cardTitleBold]} numberOfLines={1}>
                                {item.title}
                              </Text>
                              <Type role="meta" lines={2}>
                                {item.instructions}
                              </Type>
                            </View>

                            <View style={styles.cardBottom}>
                              <View style={styles.metaLine}>
                                <Text style={[TypeScale.meta, styles.marksBold]}>{item.maxScore} marks</Text>
                                <View aria-hidden>
                                  <Type role="meta">·</Type>
                                </View>
                                <Type role="meta" lines={1} style={styles.flexOne}>
                                  {formatDueSummary(item.dueAt)}
                                </Type>
                                {standingOf(item) === 'withdrawn' ? null : (
                                  <Tap label={`${item.isPublished ? 'Withdraw' : 'Delete'} ${item.title}`} onPress={() => setEnding(item)} style={styles.endLink}>
                                    <Text style={[TypeScale.meta, styles.endText]}>{item.isPublished ? 'Withdraw' : 'Delete'}</Text>
                                  </Tap>
                                )}
                              </View>
                              <View style={styles.cardActions}>
                                <Button
                                  label="Duplicate"
                                  variant="secondary"
                                  compact
                                  onPress={() => openDuplicateCreate(item)}
                                />
                                <Button
                                  label="Edit"
                                  icon="edit"
                                  variant={standingOf(item) === 'draft' ? 'primary' : 'secondary'}
                                  compact
                                  onPress={() => openEdit(item)}
                                />
                                {standingOf(item) === 'draft' ? null : (
                                  <Button
                                    label="Mark Submissions"
                                    icon="check"
                                    compact
                                    onPress={() => openInMarking(item.id)}
                                  />
                                )}
                              </View>
                            </View>
                          </View>
                        );
                      })}
                      {wide && row.length < 3
                        ? Array.from({ length: 3 - row.length }).map((_, spIdx) => (
                            <View key={`sp-${spIdx}`} style={styles.cardSpacer} />
                          ))
                        : null}
                    </View>
                  ))}
                </View>
              )}
            </Panel>
          </>
        ) : null}

        {/* TAB 2: MARKING (Embedded Speed-Grader) */}
        {shows('marking') ? renderMarking(markingAssignmentId, openFreshCreate) : null}

        {/* TAB 3: ACTIVITIES OF INTEGRATION & PRACTICALS */}
        {shows('activities') && showActivityTabs ? (
          <View style={styles.cardsStack}>
            <Panel style={styles.listPanel}>
              <View style={styles.headerRow}>
                <View style={styles.headerLeft}>
                  <Type role="cardTitle">Competency-Based Activities & Practicals</Type>
                  <Type role="meta">
                    Build Activities of Integration or verified Practicals, or mark learner submissions below.
                  </Type>
                </View>
                <View style={styles.headerActions}>
                  <Button
                    label="New Activity of Integration"
                    icon="bulb"
                    compact
                    onPress={() => router.push('/teach/assignments/new?type=integration' as Href)}
                  />
                  <Button
                    label="New Practical"
                    icon="sparkle"
                    variant="secondary"
                    compact
                    onPress={() => router.push('/teach/assignments/new?type=practical' as Href)}
                  />
                </View>
              </View>
            </Panel>
            <ActivityMarking />
          </View>
        ) : null}

        {/* TAB 4: PROJECT WORK */}
        {shows('projects') && showActivityTabs ? (
          <View style={styles.cardsStack}>
            <Panel style={styles.listPanel}>
              <View style={styles.headerRow}>
                <View style={styles.headerLeft}>
                  <Type role="cardTitle">Term Project Work (CBC)</Type>
                  <Type role="meta">
                    Author extended milestone investigations with group portfolios, or review waiting project teams below.
                  </Type>
                </View>
                <Button
                  label="New Project Brief"
                  icon="target"
                  compact
                  onPress={() => router.push('/teach/assignments/new?type=project' as Href)}
                />
              </View>
            </Panel>
            <ProjectMarking />
          </View>
        ) : null}

        {/* TAB 5: FOUNDATION & APPLIED EXERCISES */}
        {shows('exercises') && showActivityTabs ? <ExerciseOverview /> : null}

        {/* A PIECE OF WORK'S RESULTS, under the tab it is marked from */}
        {results ? <WorkResults key={results.work} work={results.work} back={activeTab === 'exercises' ? 'Back to exercises' : 'Back to marking'} onBack={results.onBack} /> : null}

        {ending ? <EndWork id={ending.id} title={ending.title} isSet={ending.isPublished} end={end} onClose={() => setEnding(null)} /> : null}

        {/* FLOATING CREATE ASSIGNMENT FORM */}
        <CreateAssignmentModal
          visible={createOpen}
          seed={createSeed}
          classes={classes}
          classesLoading={classesLoading}
          classesError={classesError}
          libraryItems={libraryItems}
          busy={createBusy}
          onClose={() => setCreateOpen(false)}
          onSubmit={onSaveAssignment}
        />
      </PageScroll>
    </ScrollHost.Provider>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: Maple.canvas },
  container: {
    width: '100%',
    maxWidth: PAGE_MAX_WIDTH,
    alignSelf: 'center',
    paddingHorizontal: PAGE_GUTTER,
    paddingVertical: Space.lg,
    gap: Space.md,
  },
  flexOne: { flex: 1, minWidth: 0 },

  headerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.sm,
  },
  headerLeft: { flex: 1, minWidth: 220, gap: 2 },
  headerActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.xs, maxWidth: '100%' },

  tabPanel: { paddingVertical: 0, paddingHorizontal: Space.sm },
  tabList: { gap: Space.md },
  tabItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    paddingVertical: Space.sm,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabItemOn: { borderBottomColor: Maple.blue },

  kpiRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm },
  kpiRowWide: { flexWrap: 'nowrap' },
  kpiCard: {
    flex: 1,
    minWidth: 160,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    padding: Space.sm,
    borderRadius: Radii.card,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
  },
  kpiCardWide: { minWidth: 0 },
  kpiIcon: {
    width: 34,
    height: 34,
    borderRadius: Radii.control,
    alignItems: 'center',
    justifyContent: 'center',
  },

  listPanel: { padding: Space.md, gap: Space.md },
  toolbarRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.sm,
  },
  filterPills: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  filterPill: {
    paddingHorizontal: Space.sm,
    paddingVertical: Space.xs,
    borderRadius: Radii.pill,
    backgroundColor: Maple.canvas,
  },
  filterPillOn: { backgroundColor: Maple.blue },

  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    minWidth: 200,
    maxWidth: 260,
    height: 34,
    paddingHorizontal: Space.sm,
    borderRadius: Radii.control,
    backgroundColor: Maple.canvas,
    borderWidth: 1,
    borderColor: Maple.border,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    color: Maple.navy,
    fontSize: TypeScale.meta.fontSize,
    alignSelf: 'stretch',
    paddingVertical: 0,
  },

  errorWrap: { gap: Space.sm, alignItems: 'flex-start' },

  cardsStack: { gap: Space.sm },
  cardsRow: { gap: Space.sm },
  cardsRowWide: { flexDirection: 'row', alignItems: 'stretch' },
  assignCard: {
    flex: 1,
    minWidth: 0,
    padding: Space.md,
    borderRadius: Radii.card,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
    justifyContent: 'space-between',
    gap: Space.md,
  },
  cardSpacer: { flex: 1, minWidth: 0 },
  cardTop: { gap: Space.xs },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.xs },
  cardBottom: {
    gap: Space.sm,
    paddingTop: Space.sm,
    borderTopWidth: 1,
    borderTopColor: Maple.canvas,
  },
  endLink: { paddingVertical: Space.xxs, paddingHorizontal: Space.xs },
  endText: { color: Maple.errorText, fontWeight: '600' },
  metaLine: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  cardActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: Space.xs },

  /* /teach/earnings typography standard */
  pageTitleBold: { color: Maple.navy, fontWeight: '800' },
  pageSub: { color: Maple.secondary },
  tabLabelOn: { color: Maple.blue, fontWeight: '600' },
  tabLabelOff: { color: Maple.secondary, fontWeight: '500' },
  kpiValueBold: { color: Maple.navy, fontWeight: '700', fontVariant: ['tabular-nums'], letterSpacing: -0.3 },
  kpiLabelBold: { color: Maple.secondary, fontWeight: '600' },
  pillTextOn: { color: Maple.white, fontWeight: '600' },
  pillTextOff: { color: Maple.body, fontWeight: '500' },
  cardTitleBold: { color: Maple.navy, fontWeight: '700', letterSpacing: -0.2 },
  marksBold: { color: Maple.navy, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
