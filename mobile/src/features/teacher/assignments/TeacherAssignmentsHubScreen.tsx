/**
 * Unified Teacher Assignments Hub (/teach/assignments).
 * Combines:
 *   - All Assignments (KPIs, search, filters, 3-column aligned card grid)
 *   - Marking / Speed-Grader (embedded 3-column rubric grading workspace)
 *   - Activities of Integration & Project Work marking tabs (on live API builds)
 *   - Floating Create Assignment Modal triggered via the "Create Assignment" button.
 */
import { type Href, router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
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
} from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { Panel } from '@/features/learner/home/DashboardKit';
import { ActivityMarking } from '@/features/teacher/activities/ActivityMarking';
import { useWaitingActivityWork } from '@/features/teacher/activities/activities-api';
import { ExerciseOverview } from '@/features/teacher/activities/ExerciseOverview';
import { useStaffExercises } from '@/features/teacher/activities/exercises-api';
import { ProjectMarking } from '@/features/teacher/activities/ProjectMarking';
import { useWaitingTeams } from '@/features/teacher/activities/projects-api';
import { useTeacherClassSpacesApi } from '@/features/teacher/class-spaces/class-spaces-api';
import { useTeacherGradingApi } from '@/features/teacher/grading/grading-api';
import {
  LiveTeacherGradingScreen,
  SampleTeacherGradingScreen,
} from '@/features/teacher/grading/TeacherGradingScreen';
import { PAGE_GUTTER, PAGE_MAX_WIDTH } from '@/lib/layout';
import { useAssignments } from '@/lib/learning/queries';
import { useLibrary } from '@/lib/library/queries';
import type { AssignmentBuilder } from '@/mock/teacher-assignment-new';
import type { SpeedGrader } from '@/mock/teacher-speed-grader';

import { type AssessmentWithConfig, usePublishTeacherAssignment } from './assignment-builder-api';
import {
  type AssignableClass,
  type AssignmentAttachment,
  computeDueDate,
  type CreateAssignmentPayload,
  curriculumAlignmentLabel,
  formatDueSummary,
  formatOptionByKey,
  parseBuilderConfig,
  type RecentAssignmentItem,
} from './assignment-builder-data';
import { type CreateAssignmentDraftSeed, CreateAssignmentModal } from './CreateAssignmentModal';

export type AssignmentsHubTab = 'assignments' | 'marking' | 'activities' | 'projects' | 'exercises';
type StatusFilter = 'all' | 'published' | 'draft';

function toAssignmentItem(a: AssessmentWithConfig): RecentAssignmentItem {
  const cfg = parseBuilderConfig(a.builder_config);
  return {
    id: a.id,
    title: a.title,
    instructions: a.instructions,
    maxScore: Math.round(Number(a.max_score) || 100),
    isPublished: a.is_published,
    dueAt: a.due_at ?? null,
    format: cfg.format ?? (a.type === 'quiz' ? 'quiz' : 'homework'),
    requireViva: Boolean(cfg.require_viva),
    rubricCount: Array.isArray(cfg.rubric) ? cfg.rubric.length : 0,
    curriculum: cfg.curriculum,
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

  const assignmentsQuery = useAssignments();
  const gradingQuery = useTeacherGradingApi(resolvedAssignmentId);
  const classesQuery = useTeacherClassSpacesApi();
  const libraryQuery = useLibrary('');
  const activityWork = useWaitingActivityWork();
  const teams = useWaitingTeams();
  const exercises = useStaffExercises();
  const publish = usePublishTeacherAssignment();

  const items = useMemo<RecentAssignmentItem[]>(
    () => ((assignmentsQuery.data ?? []) as AssessmentWithConfig[]).map(toAssignmentItem),
    [assignmentsQuery.data],
  );

  const classes = useMemo<AssignableClass[]>(
    () =>
      (classesQuery.data?.spaces ?? [])
        .filter((sp) => sp.status !== 'archived')
        .map((sp) => ({
          id: sp.id,
          title: sp.title,
          subtitle: `${sp.term_title || 'Term 3'} · ${sp.students_count} students`,
          studentCount: sp.students_count,
        })),
    [classesQuery.data],
  );

  const libraryItems = useMemo<AssignmentAttachment[]>(
    () =>
      (libraryQuery.data ?? []).slice(0, 12).map((item) => ({
        name: item.title,
        meta: `${item.subject_name || 'Library'} · ${item.content_type}`,
        url: item.external_url || item.file_url || undefined,
      })),
    [libraryQuery.data],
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
      toGradeCount={gradingQuery.data?.counts.to_grade ?? 0}
      activitiesWaiting={activityWork.data?.length ?? 0}
      projectsWaiting={teams.data?.length ?? 0}
      exercisesCount={exercises.data?.length ?? 0}
      classes={classes}
      classesLoading={classesQuery.isPending && !classesQuery.data}
      libraryItems={libraryItems}
      createBusy={publish.isPending}
      onCreateAssignment={async (payload) => {
        const saved = await publish.mutateAsync(payload);
        return saved.id;
      }}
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

  const classes = useMemo<AssignableClass[]>(
    () =>
      builder.classes.map((c, idx) => ({
        id: idx + 1,
        title: c.title,
        subtitle: c.subtitle,
        studentCount: idx === 0 ? 32 : idx === 1 ? 28 : 24,
      })),
    [builder.classes],
  );

  const [items, setItems] = useState<RecentAssignmentItem[]>([
    {
      id: 33,
      title: builder.initialTitle,
      instructions: builder.initialInstructions,
      maxScore: 100,
      isPublished: true,
      dueAt: computeDueDate('three_days', '23:59'),
      format: 'homework',
      requireViva: true,
      rubricCount: builder.rubric.length,
    },
    {
      id: 34,
      title: 'Trigonometry Ratios — Guided Lab Draft',
      instructions: 'Measure three right-angled triangles and calculate sine, cosine, and tangent ratios.',
      maxScore: 50,
      isPublished: false,
      dueAt: computeDueDate('one_week', '17:00'),
      format: 'practical',
      requireViva: false,
      rubricCount: 3,
    },
    {
      id: 32,
      title: 'Quadratic Equations – Problem Set 1',
      instructions: 'Solve equations using factoring and the quadratic formula with full verification.',
      maxScore: 100,
      isPublished: true,
      dueAt: computeDueDate('tomorrow', '23:59'),
      format: 'homework',
      requireViva: true,
      rubricCount: 5,
    },
    {
      id: 31,
      title: 'Chemical Reactions — Quick Concept Quiz',
      instructions: 'Balance 10 chemical equations and identify exothermic vs endothermic reactions.',
      maxScore: 40,
      isPublished: true,
      dueAt: computeDueDate('two_weeks', '17:00'),
      format: 'quiz',
      requireViva: false,
      rubricCount: 3,
    },
  ]);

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
      libraryItems={libraryItems}
      createBusy={false}
      onCreateAssignment={async (payload) => {
        const id = Date.now();
        setItems((prev) => [
          {
            id,
            title: payload.title,
            instructions: payload.instructions,
            maxScore: Number(payload.max_score) || 100,
            isPublished: payload.is_published,
            dueAt: payload.due_at ?? null,
            format: payload.builder_config.format,
            requireViva: payload.builder_config.require_viva,
            rubricCount: payload.builder_config.rubric.length,
          },
          ...prev,
        ]);
        return id;
      }}
      renderMarking={(_assignmentId, onOpenCreate) => (
        <SampleTeacherGradingScreen g={grader} embedded onOpenCreate={onOpenCreate} />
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
  libraryItems: readonly AssignmentAttachment[];
  createBusy: boolean;
  onCreateAssignment: (payload: CreateAssignmentPayload) => Promise<number>;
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
  libraryItems,
  createBusy,
  onCreateAssignment,
  renderMarking,
}: HubProps) {
  const { wide } = useShell();

  const [activeTab, setActiveTab] = useState<AssignmentsHubTab>(initialTab);
  const [markingAssignmentId, setMarkingAssignmentId] = useState<number | undefined>(initialAssignmentId);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [query, setQuery] = useState('');

  const [createOpen, setCreateOpen] = useState(initialCreateOpen);
  const [createSeed, setCreateSeed] = useState<CreateAssignmentDraftSeed | undefined>(undefined);

  const publishedCount = useMemo(() => assignments.filter((a) => a.isPublished).length, [assignments]);
  const draftCount = assignments.length - publishedCount;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return assignments.filter((a) => {
      if (statusFilter === 'published' && !a.isPublished) return false;
      if (statusFilter === 'draft' && a.isPublished) return false;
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
    setCreateSeed({
      title: `${item.title} (Copy)`,
      instructions: item.instructions,
      format: item.format,
      maxScore: item.maxScore,
      requireViva: item.requireViva,
    });
    setCreateOpen(true);
  };

  const openInMarking = (assignmentId?: number) => {
    setMarkingAssignmentId(assignmentId);
    setActiveTab('marking');
  };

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
      value: String(toGradeCount),
      icon: 'sparkle' as const,
      fg: Maple.error,
      bg: Maple.errorSoft,
      onPress: () => setActiveTab('marking'),
    },
  ];

  return (
    <PageScroll style={styles.scroll} contentContainerStyle={styles.container}>
      {/* Unified Header Strip */}
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <Text style={[TypeScale.pageTitle, styles.pageTitleBold]}>Assignments</Text>
          <Text style={[TypeScale.bodySecondary, styles.pageSub]}>
            {publishedCount} published · {draftCount} {draftCount === 1 ? 'draft' : 'drafts'} · {toGradeCount} submissions waiting to mark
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
      {activeTab === 'assignments' ? (
        <>
          {/* 4-Tile Single-Row KPI Strip */}
          <View style={[styles.kpiRow, wide && styles.kpiRowWide]}>
            {kpis.map((k) => (
              <Tap
                key={k.label}
                label={`${k.label}: ${k.value}`}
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
                              <Badge
                                label={item.isPublished ? 'Published' : 'Draft'}
                                tone={item.isPublished ? 'good' : 'warning'}
                              />
                              <Badge label={fmt.title} tone="info" />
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
                              <Type role="meta">·</Type>
                              <Type role="meta" lines={1} style={styles.flexOne}>
                                {formatDueSummary(item.dueAt)}
                              </Type>
                            </View>
                            <View style={styles.cardActions}>
                              <Button
                                label="Duplicate"
                                variant="secondary"
                                compact
                                onPress={() => openDuplicateCreate(item)}
                              />
                              <Button
                                label="Mark Submissions"
                                icon="check"
                                compact
                                onPress={() => openInMarking(item.id)}
                              />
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
      {activeTab === 'marking' ? renderMarking(markingAssignmentId, openFreshCreate) : null}

      {/* TAB 3: ACTIVITIES OF INTEGRATION & PRACTICALS */}
      {activeTab === 'activities' && showActivityTabs ? (
        <View style={styles.cardsStack}>
          <Panel style={styles.listPanel}>
            <View style={styles.headerRow}>
              <View style={styles.headerLeft}>
                <Type role="cardTitle">Competency-Based Activities & Practicals</Type>
                <Type role="meta">
                  Build official NCDC Activities of Integration or verified Practicals, or mark learner submissions below.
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
      {activeTab === 'projects' && showActivityTabs ? (
        <View style={styles.cardsStack}>
          <Panel style={styles.listPanel}>
            <View style={styles.headerRow}>
              <View style={styles.headerLeft}>
                <Type role="cardTitle">Term Project Work (NCDC CBC)</Type>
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
      {activeTab === 'exercises' && showActivityTabs ? <ExerciseOverview /> : null}

      {/* FLOATING CREATE ASSIGNMENT FORM */}
      <CreateAssignmentModal
        visible={createOpen}
        seed={createSeed}
        classes={classes}
        classesLoading={classesLoading}
        libraryItems={libraryItems}
        busy={createBusy}
        onClose={() => setCreateOpen(false)}
        onSubmit={onCreateAssignment}
      />
    </PageScroll>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: Maple.blueSoft },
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
  headerActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.xs },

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
  metaLine: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  cardActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Space.xs },

  /* /teach/earnings typography standard */
  pageTitleBold: { color: Maple.navy, fontWeight: '800', letterSpacing: -0.4 },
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
