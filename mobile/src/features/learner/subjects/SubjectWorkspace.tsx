/**
 * Unified Subject Workspace (Reference Image 1 + Reference Image 2):
 *
 * The single integrated academic workspace for any subject (/learn/subjects/[key]).
 * - Default entry: Reference Image 2 (Subject Resources Hub), All Terms, All Topics, All Resources
 * - Opening any Book, Class Notes, or Topic Notes: Reference Image 1 (Spacious A4 Reading Workspace)
 * - Persistent Global Shell, Breadcrumb, Compact Subject Header, 8 Subject Navigation Tabs,
 *   Collapsible Left Curriculum Structure Tree, and Collapsible Context-Aware Right Panel
 * - Responsive mobile sheets for Curriculum Structure and Contextual Learning Tools
 */
import Head from 'expo-router/head';
import { type Href, router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Badge, Button, EmptyState, ProgressBar, Screen, Tap, Type, useShell } from '@/components/ui';
import { Sheet } from '@/components/ui/Sheet';
import { IconSize, Maple, Radii, Space } from '@/constants/maple';
import { curriculumAlignmentLabel, parseBuilderConfig } from '@/features/teacher/assignments/assignment-builder-data';
import { useSubjectProgress } from '@/lib/curriculum/progress-queries';
import { dueLabel } from '@/lib/format/dates';
import { useAssignments, useGrades, usePracticePapers, useSubmissions } from '@/lib/learning/queries';
import { studentWork } from '@/lib/learning/work';
import { mockData } from '@/lib/mock';

import { A4ReadingWorkspace } from './A4ReadingWorkspace';
import { ActivityWorkspace } from './ActivityWorkspace';
import { ContextualRightPanel } from './ContextualRightPanel';
import { CurriculumTreePanel } from './CurriculumTreePanel';
import { ExerciseWorkspace } from './ExerciseWorkspace';
import { ProjectWorkspace } from './ProjectWorkspace';
import {
  levelLabel,
  papersFor,
  parseTopic,
  plural,
  type SubjectPage,
  topicStatus,
} from './subject-library';
import { parseActivity } from './activity';
import { parseExercise } from './exercise';
import { parseProject } from './project';
import { subjectSlug } from './subject-nav';
import { ActivityRow, ExerciseRow, Heading, PaperRow, ProjectRow, RowList } from './SubjectParts';
import { SubjectResourcesHub } from './SubjectResourcesHub';
import { StatusMark, statusLabel } from './SubjectShelves';
import { openResource, useProgress, useSatPapers, useSubjectTopic } from './subjects-api';
import { SubjectWorkspaceHeader } from './SubjectWorkspaceHeader';
import {
  buildSubjectCatalog,
  type CatalogItem,
  type CatalogSort,
  type CatalogStatusFilter,
  type CatalogViewMode,
  categoryCounts,
  filterSubjectCatalog,
  groupTopicsByTerm,
  parseWorkspaceRoute,
  type ProjectsSubTab,
  type ResourceCategory,
  sortSubjectCatalog,
  type SubjectAssignmentItem,
  subjectHeaderMetrics,
  topicTermMap,
  type TopicTerm,
  type WorkspaceTab,
} from './subject-workspace';

interface SubjectWorkspaceProps {
  page: SubjectPage;
  curriculum: string;
}

export function SubjectWorkspace({ page, curriculum }: SubjectWorkspaceProps) {
  const { wide } = useShell();
  const params = useLocalSearchParams<{
    tab?: string;
    category?: string;
    subtab?: string;
    term?: string;
    topic?: string;
    exercise?: string;
    activity?: string;
    practical?: string;
    project?: string;
    q?: string;
  }>();

  const papersQuery = usePracticePapers();
  const progress = useProgress();
  const subjectProgressQuery = useSubjectProgress(page.subject.key);

  const mock = mockData();
  const assignments = useSubjectAssignmentsData(page, Boolean(mock));

  const route = parseWorkspaceRoute(params);
  const termGroups = useMemo(() => groupTopicsByTerm(page.topics), [page.topics]);
  const termByTopic = useMemo(() => topicTermMap(termGroups), [termGroups]);

  const parsedTopicId = parseTopic(params.topic, page.topics);
  const rawTerm = typeof params.term === 'string' ? Number(params.term) : NaN;
  const selectedTerm: 1 | 2 | 3 | null =
    parsedTopicId !== null
      ? (termByTopic.get(parsedTopicId) ?? null)
      : rawTerm === 1 || rawTerm === 2 || rawTerm === 3
        ? rawTerm
        : null;

  const selectedTermTopic = useMemo(() => {
    if (parsedTopicId === null) return null;
    for (const g of termGroups) {
      const found = g.topics.find((t) => t.id === parsedTopicId);
      if (found) return found;
    }
    return null;
  }, [parsedTopicId, termGroups]);

  const activeTopicForContext = parsedTopicId;
  const topicContextQuery = useSubjectTopic(page.subject.key, activeTopicForContext ?? 0);
  const topicContextData = activeTopicForContext ? (topicContextQuery.data ?? null) : null;

  // Local interactive UI state (preserved across tab switches)
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [mobileLeftSheet, setMobileLeftSheet] = useState(false);
  const [mobileRightSheet, setMobileRightSheet] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [query, setQuery] = useState(typeof params.q === 'string' ? params.q : '');
  const [statusFilter, setStatusFilter] = useState<CatalogStatusFilter>('all');
  const [sort, setSort] = useState<CatalogSort>('relevant');
  const [viewMode, setViewMode] = useState<CatalogViewMode>('grid');
  const [asgFilter, setAsgFilter] = useState<'all' | 'todo' | 'draft' | 'submitted' | 'graded'>('all');

  const papersList = useMemo(() => papersQuery.data ?? [], [papersQuery.data]);
  const subjectPapers = useMemo(() => papersFor(page.subject, papersList), [page.subject, papersList]);

  const catalog = useMemo(
    () =>
      buildSubjectCatalog({
        page,
        papers: papersList,
        assignments,
        progress,
        termByTopic,
      }),
    [page, papersList, assignments, progress, termByTopic],
  );

  const counts = useMemo(
    () =>
      categoryCounts(catalog, {
        term: selectedTerm,
        topicId: parsedTopicId,
        query,
        status: statusFilter,
      }),
    [catalog, selectedTerm, parsedTopicId, query, statusFilter],
  );

  const filteredCatalog = useMemo(
    () =>
      sortSubjectCatalog(
        filterSubjectCatalog(catalog, {
          category: route.category,
          term: selectedTerm,
          topicId: parsedTopicId,
          query,
          status: statusFilter,
        }),
        sort,
      ),
    [catalog, route.category, selectedTerm, parsedTopicId, query, statusFilter, sort],
  );

  const outcomesCount = useMemo(() => {
    const topicsProgress = subjectProgressQuery.data?.topics;
    if (!topicsProgress || topicsProgress.length === 0) return null;
    const sum = topicsProgress.reduce((n, t) => n + (t.outcomes?.of ?? 0), 0);
    return sum > 0 ? sum : null;
  }, [subjectProgressQuery.data]);

  const metrics = useMemo(
    () =>
      subjectHeaderMetrics({
        page,
        termGroups,
        totalCatalogCount: catalog.length,
        outcomesCount,
      }),
    [page, termGroups, catalog.length, outcomesCount],
  );

  const activeExercise = parseExercise(params.exercise, page.exercises ?? []);
  const activeActivity = parseActivity(params.activity, page.activities ?? []);
  const activePractical = parseActivity(params.practical, page.practicals ?? []);
  const activeProject = parseProject(params.project, page.projects ?? []);

  const isReadingMode = route.tab === 'topics' && parsedTopicId !== null && activeExercise === null;

  // Navigation handlers preserving academic context
  const selectTab = (tab: WorkspaceTab) => {
    router.setParams({
      tab,
      exercise: undefined,
      activity: undefined,
      practical: undefined,
      project: undefined,
      ...(tab === 'resources' ? {} : { category: undefined }),
    });
  };

  const selectCategory = (cat: ResourceCategory) => {
    if (cat === 'assignments') {
      selectTab('assignments');
      return;
    }
    if (cat === 'exercises') {
      selectTab('exercises');
      return;
    }
    if (cat === 'projects') {
      selectTab('projects');
      return;
    }
    if (cat === 'assessments') {
      selectTab('assessments');
      return;
    }
    router.setParams({
      tab: 'resources',
      category: cat === 'all' ? undefined : cat,
    });
  };

  const selectAllTopics = () => {
    router.setParams({
      term: undefined,
      topic: undefined,
      exercise: undefined,
    });
    setMobileLeftSheet(false);
  };

  const selectTerm = (term: 1 | 2 | 3 | null) => {
    router.setParams({
      term: term ? String(term) : undefined,
      topic: undefined,
    });
  };

  const selectTopic = (topicId: number, term: TopicTerm) => {
    router.setParams({
      term: term === null ? undefined : String(term),
      topic: String(topicId),
      exercise: undefined,
    });
    setMobileLeftSheet(false);
  };

  const clearFilters = () => {
    setQuery('');
    setStatusFilter('all');
    setSort('relevant');
    router.setParams({
      category: undefined,
      term: undefined,
      topic: undefined,
      q: undefined,
    });
  };

  /** Centralized Resource Navigation Resolver (Section 55): distinguishes categories vs individual resources. */
  const openCatalogItem = (item: CatalogItem) => {
    switch (item.kind) {
      // A book, notes or other file opens in the reader, which holds its pages, the learner's notes,
      // bookmarks and highlights, and records how far they read.
      case 'book':
      case 'notes':
      case 'other':
        openResource({ kind: 'item', id: item.sourceId });
        return;
      case 'lesson':
        if (item.numericId !== undefined) {
          openResource({ kind: 'lesson', id: item.numericId });
        }
        return;
      case 'video':
        openResource({ kind: 'item', id: item.sourceId });
        return;
      case 'paper':
        if (item.numericId !== undefined) {
          openResource({ kind: 'paper', id: item.numericId });
        }
        return;
      case 'assignment':
        router.push(
          (item.rawAssignment?.state === 'graded'
            ? { pathname: '/learn/assignments/[id]/feedback', params: { id: item.sourceId } }
            : { pathname: '/learn/assignments/[id]', params: { id: item.sourceId } }) as Href,
        );
        return;
      case 'exercise':
        if (item.numericId !== undefined) {
          router.setParams({ tab: 'exercises', exercise: String(item.numericId) });
        }
        return;
      case 'project':
        if (item.numericId !== undefined) {
          router.setParams({ tab: 'projects', subtab: 'projects', project: String(item.numericId) });
        }
        return;
      case 'activity':
        if (item.numericId !== undefined) {
          router.setParams({ tab: 'projects', subtab: 'activities', activity: String(item.numericId) });
        }
        return;
      case 'practical':
        if (item.numericId !== undefined) {
          router.setParams({ tab: 'projects', subtab: 'practicals', practical: String(item.numericId) });
        }
        return;
    }
  };

  const closeReader = () => router.setParams({ topic: undefined });

  const toggleFocus = () => {
    setFocusMode((f) => {
      const next = !f;
      if (next) {
        setLeftOpen(false);
        setRightOpen(false);
      } else {
        setLeftOpen(true);
        setRightOpen(true);
      }
      return next;
    });
  };

  const leftTree = (
    <CurriculumTreePanel
      page={page}
      termGroups={termGroups}
      selectedTerm={selectedTerm}
      selectedTopicId={parsedTopicId}
      onSelectAll={selectAllTopics}
      onSelectTerm={(t) => selectTerm(t)}
      onSelectTopic={selectTopic}
      onCollapse={wide ? () => setLeftOpen(false) : () => setMobileLeftSheet(false)}
    />
  );

  const rightPanel = (
    <ContextualRightPanel
      page={page}
      topicData={topicContextData}
      selectedTopicId={activeTopicForContext}
      selectedTopicName={selectedTermTopic?.name ?? null}
      readingMode={isReadingMode}
      progress={progress}
      assignments={assignments}
      catalog={catalog}
      onSelectTab={(t) => {
        setMobileRightSheet(false);
        selectTab(t);
      }}
      onOpenItem={(item) => {
        setMobileRightSheet(false);
        openCatalogItem(item);
      }}
      onOpenExercise={(id) => {
        setMobileRightSheet(false);
        router.setParams({ tab: 'exercises', exercise: String(id) });
      }}
      onOpenActivity={(id) => {
        setMobileRightSheet(false);
        router.setParams({ tab: 'projects', subtab: 'activities', activity: String(id) });
      }}
      onOpenProject={(id) => {
        setMobileRightSheet(false);
        router.setParams({ tab: 'projects', subtab: 'projects', project: String(id) });
      }}
      onCollapse={wide ? () => setRightOpen(false) : () => setMobileRightSheet(false)}
    />
  );

  const showLeftDesk = wide && leftOpen && !focusMode;
  const showRightDesk = wide && rightOpen && !focusMode;

  return (
    <Screen width="wide">
      {/* The address names the subject by number, which says nothing read aloud. */}
      <Head>
        <title>{`${page.subject.name} · Maple`}</title>
      </Head>
      <SubjectWorkspaceHeader
        subject={page.subject}
        curriculum={curriculum}
        metrics={metrics}
        activeTab={route.tab}
        selectedTerm={selectedTerm}
        selectedTopicName={selectedTermTopic?.name ?? null}
        wide={wide}
        focusMode={focusMode}
        leftOpen={leftOpen}
        rightOpen={rightOpen}
        onSelectTab={selectTab}
        onClearTopic={selectAllTopics}
        onOpenSettings={() => setSettingsOpen(true)}
        onToggleLeft={() => (wide ? setLeftOpen((v) => !v) : setMobileLeftSheet(true))}
        onToggleRight={() => (wide ? setRightOpen((v) => !v) : setMobileRightSheet(true))}
        onToggleFocus={toggleFocus}
      />

      {/* 3-Column Integrated Workspace Shell */}
      <View style={[st.workspace, wide && st.workspaceDesk]}>
        {showLeftDesk ? <View style={st.leftCol}>{leftTree}</View> : null}

        <View style={st.centerCol}>
          {route.tab === 'resources' ? (
            /* Reference Image 2: Subject Resources Hub (DEFAULT) */
            <SubjectResourcesHub
              page={page}
              wide={wide}
              allItems={catalog}
              filteredItems={filteredCatalog}
              counts={counts}
              category={route.category}
              termGroups={termGroups}
              selectedTerm={selectedTerm}
              selectedTopicId={parsedTopicId}
              selectedTopicName={selectedTermTopic?.name ?? null}
              query={query}
              statusFilter={statusFilter}
              sort={sort}
              viewMode={viewMode}
              onCategoryChange={selectCategory}
              onTermChange={selectTerm}
              onTopicChange={(id) => {
                if (id === null) router.setParams({ topic: undefined });
                else router.setParams({ topic: String(id) });
              }}
              onQueryChange={(text) => {
                setQuery(text);
                router.setParams({ q: text || undefined });
              }}
              onStatusChange={setStatusFilter}
              onSortChange={setSort}
              onViewModeChange={setViewMode}
              onClearFilters={clearFilters}
              onOpenItem={openCatalogItem}
            />
          ) : route.tab === 'topics' ? (
            parsedTopicId !== null ? (
              activeExercise !== null ? (
                <View style={st.panel}>
                  <ExerciseWorkspace subjectKey={page.subject.key} exercise={activeExercise} inTopic />
                </View>
              ) : (
                /* Reference Image 1: A4 Topic Notes & Learning Workspace */
                <A4ReadingWorkspace
                  page={page}
                  topic={selectedTermTopic}
                  progress={progress}
                  focusMode={focusMode}
                  onToggleFocus={toggleFocus}
                  onCloseReader={closeReader}
                  onOpenItem={openCatalogItem}
                  onOpenExercise={(id) => router.setParams({ exercise: String(id) })}
                  onOpenActivity={(id) => router.setParams({ tab: 'projects', subtab: 'activities', topic: undefined, activity: String(id) })}
                  onOpenPractical={(id) => router.setParams({ tab: 'projects', subtab: 'practicals', topic: undefined, practical: String(id) })}
                  onOpenProject={(id) => router.setParams({ tab: 'projects', subtab: 'projects', topic: undefined, project: String(id) })}
                  catalog={catalog}
                />
              )
            ) : (
              <TopicsIndexView
                page={page}
                termGroups={termGroups}
                selectedTerm={selectedTerm}
                onSelectTopic={(id) => router.setParams({ topic: String(id) })}
              />
            )
          ) : route.tab === 'overview' ? (
            <OverviewTabView
              page={page}
              curriculum={curriculum}
              termGroups={termGroups}
              catalog={catalog}
              assignments={assignments}
              onSelectTab={selectTab}
              onSelectTopic={(id, term) => {
                router.setParams({ tab: 'topics', term: term === null ? undefined : String(term), topic: String(id) });
              }}
              onOpenItem={openCatalogItem}
            />
          ) : route.tab === 'exercises' ? (
            <View style={st.panel}>
              {activeExercise !== null ? (
                <ExerciseWorkspace subjectKey={page.subject.key} exercise={activeExercise} />
              ) : (
                <ExercisesTabView
                  page={page}
                  topicId={parsedTopicId}
                  onClearTopic={() => router.setParams({ topic: undefined })}
                />
              )}
            </View>
          ) : route.tab === 'assignments' ? (
            <AssignmentsTabView
              page={page}
              assignments={assignments}
              filter={asgFilter}
              onFilter={setAsgFilter}
              topicId={parsedTopicId}
              topicName={selectedTermTopic?.name ?? null}
              onClearTopic={() => router.setParams({ topic: undefined })}
            />
          ) : route.tab === 'assessments' ? (
            <AssessmentsTabView page={page} papers={subjectPapers} />
          ) : route.tab === 'projects' ? (
            <ProjectsAndIntegrationView
              page={page}
              subTab={route.projectsSubTab}
              activeProject={activeProject}
              activeActivity={activeActivity}
              activePractical={activePractical}
              onSubTab={(sub) =>
                router.setParams({
                  tab: 'projects',
                  subtab: sub,
                  project: undefined,
                  activity: undefined,
                  practical: undefined,
                })
              }
            />
          ) : (
            <SubjectProgressView
              page={page}
              progressData={subjectProgressQuery.data ?? null}
              catalog={catalog}
              assignments={assignments}
              onOpenItem={openCatalogItem}
              onSelectTab={selectTab}
            />
          )}
        </View>

        {showRightDesk ? <View style={st.rightCol}>{rightPanel}</View> : null}
      </View>

      {/* Mobile Curriculum Structure Sheet */}
      <Sheet
        visible={mobileLeftSheet}
        onClose={() => setMobileLeftSheet(false)}
        title={`${page.subject.name} Curriculum`}>
        {leftTree}
      </Sheet>

      {/* Mobile Contextual Learning Tools Sheet */}
      <Sheet
        visible={mobileRightSheet}
        onClose={() => setMobileRightSheet(false)}
        title="Learning Context & Tools">
        {rightPanel}
      </Sheet>

      {/* Subject Settings Sheet */}
      <Sheet
        visible={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        title={`Subject Settings · ${page.subject.name}`}>
        <View style={st.settingsBody}>
          {curriculum ? (
            <View style={st.settingRow}>
              <Type role="label">Active Curriculum</Type>
              <Type role="bodySecondary">{curriculum}</Type>
            </View>
          ) : null}
          <View style={st.settingRow}>
            <Type role="label">Academic Class</Type>
            <Type role="bodySecondary">{levelLabel(page.subject.level.name)}</Type>
          </View>
          <View style={st.settingActions}>
            <Button
              label="Manage My Subjects"
              icon="settings"
              size="compact"
              onPress={() => {
                setSettingsOpen(false);
                router.push('/get-started');
              }}
            />
            <Button
              label="Open the Curriculum"
              variant="secondary"
              icon="book"
              size="compact"
              onPress={() => {
                setSettingsOpen(false);
                router.push('/curriculum');
              }}
            />
          </View>
        </View>
      </Sheet>
    </Screen>
  );
}

/* ────────────────────────────── Data Hooks ────────────────────────────── */

function useSubjectAssignmentsData(page: SubjectPage, isMock: boolean): readonly SubjectAssignmentItem[] {
  const assignmentsQuery = useAssignments();
  const submissionsQuery = useSubmissions();
  const gradesQuery = useGrades();

  return useMemo(() => {
    const wanted = subjectSlug(page.subject.name);
    if (isMock) {
      const m = mockData();
      return (m?.learner.assignments ?? [])
        .filter((a) => subjectSlug(a.subject) === wanted)
        .map((a) => ({
          id: a.id,
          title: a.title,
          detail: `${a.subject} · ${a.due}`,
          dueLabel: a.due,
          state: a.state === 'due' ? 'todo' : a.state,
          badge: a.state === 'graded' && 'score' in a ? `${a.score}/${a.max}` : a.state === 'due' ? 'To do' : a.state === 'draft' ? 'Draft' : a.state === 'submitted' ? 'Submitted' : 'Marked',
          topicId: null,
          topicName: '',
          marks: 'max' in a && a.max ? `${a.max} marks` : 'Assignment',
        }));
    }

    const byId = new Map((assignmentsQuery.data ?? []).map((a) => [a.id, a]));
    const work = studentWork(
      assignmentsQuery.data ?? [],
      submissionsQuery.data ?? [],
      gradesQuery.data ?? [],
    );
    return work
      .filter((w) => {
        const a = byId.get(w.assessmentId);
        if (!a) return false;
        if (page.subject.class !== null && a.target_group === page.subject.class) return true;
        const cfg = parseBuilderConfig((a as { builder_config?: unknown }).builder_config);
        if (cfg.curriculum?.subject_name && subjectSlug(cfg.curriculum.subject_name) === wanted) return true;
        const text = `${a.title} ${a.instructions ?? ''}`.toLowerCase();
        return text.includes(wanted.replace(/-/g, ' ')) || text.includes(page.subject.name.toLowerCase());
      })
      .map((w) => {
        const a = byId.get(w.assessmentId);
        const cfg = parseBuilderConfig((a as { builder_config?: unknown } | undefined)?.builder_config);
        const aligned = curriculumAlignmentLabel(cfg.curriculum);
        const due = w.dueAt ? dueLabel(w.dueAt) : null;
        return {
          id: String(w.assessmentId),
          title: w.title,
          detail: [aligned, due].filter(Boolean).join(' · ') || 'Class assignment',
          dueLabel: due ?? 'Open',
          state: w.state,
          badge: w.state === 'graded' && w.score ? `${w.score}/${w.maxScore}` : w.state === 'todo' ? 'To do' : w.state === 'submitted' ? 'Submitted' : 'Marked',
          topicId: cfg.curriculum?.topic_id ?? null,
          topicName: cfg.curriculum?.topic_name ?? '',
          marks: w.maxScore ? `${w.maxScore} marks` : 'Assignment',
        };
      });
  }, [page.subject.name, page.subject.class, isMock, assignmentsQuery.data, submissionsQuery.data, gradesQuery.data]);
}

/* ────────────────────────────── Tab Views ────────────────────────────── */

function OverviewTabView({
  page,
  curriculum,
  termGroups,
  catalog,
  assignments,
  onSelectTab,
  onSelectTopic,
  onOpenItem,
}: {
  page: SubjectPage;
  curriculum: string;
  termGroups: ReturnType<typeof groupTopicsByTerm>;
  catalog: readonly CatalogItem[];
  assignments: readonly SubjectAssignmentItem[];
  onSelectTab: (tab: WorkspaceTab) => void;
  onSelectTopic: (topicId: number, term: TopicTerm) => void;
  onOpenItem: (item: CatalogItem) => void;
}) {
  const recommended = catalog.slice(0, 4);
  return (
    <View style={st.stack}>
      <View style={st.panel}>
        <Heading icon="home" title={`${page.subject.name} Overview`} />
        <Type role="body">
          {`Everything you need for ${levelLabel(page.subject.level.name)} ${page.subject.name}${curriculum ? ` under the ${curriculum}` : ''} — digital books, class notes, video lessons, past papers, assignments, exercises, Activities of Integration and project work.`}
        </Type>
        <View style={st.actionRow}>
          <Button label="Browse All Resources" icon="play" size="compact" onPress={() => onSelectTab('resources')} />
          <Button label="Explore Topics & Terms" variant="secondary" icon="layers" size="compact" onPress={() => onSelectTab('topics')} />
          <Button label="View Assignments" variant="secondary" icon="clipboard" size="compact" onPress={() => onSelectTab('assignments')} />
        </View>
      </View>

      {/* Curriculum Roadmap by Term */}
      <View style={st.panel}>
        <Heading icon="calendar" title="Curriculum Roadmap" />
        <View style={st.stack}>
          {termGroups.map((g) => (
            <View key={g.term ?? 'topics'} style={st.roadTerm}>
              <Type role="label">{`${g.label} (${plural(g.topics.length, 'topic', 'topics')})`}</Type>
              <View style={st.topicChips}>
                {g.topics.map((t) => (
                  <Tap
                    key={t.id}
                    role="link"
                    label={`Open topic ${t.name}`}
                    onPress={() => onSelectTopic(t.id, g.term)}
                    style={st.topicChip}
                    hoverStyle={st.hoverSoft}>
                    <Type role="meta">{`${t.number}. ${t.name}`}</Type>
                  </Tap>
                ))}
              </View>
            </View>
          ))}
        </View>
      </View>

      {/* Recommended Resources */}
      {recommended.length > 0 ? (
        <View style={st.panel}>
          <Heading
            icon="book"
            title="Recommended Resources"
            action={<Button label="All Resources" variant="tertiary" size="compact" onPress={() => onSelectTab('resources')} />}
          />
          <RowList>
            {recommended.map((item) => (
              <Tap
                key={item.id}
                role="link"
                label={`${item.title}, ${item.ctaLabel}`}
                onPress={() => onOpenItem(item)}
                style={st.simpleRow}
                hoverStyle={st.hoverSoft}>
                <Icon name={item.icon} size={IconSize.inline} color={Maple.blue} />
                <View style={st.grow}>
                  <Type role="label" lines={1}>
                    {item.title}
                  </Type>
                  <Type role="meta" lines={1}>
                    {`${item.typeLabel} · ${item.meta}`}
                  </Type>
                </View>
                <Badge label={item.ctaLabel} tone="info" />
              </Tap>
            ))}
          </RowList>
        </View>
      ) : null}

      {/* Upcoming Assignments */}
      {assignments.length > 0 ? (
        <View style={st.panel}>
          <Heading
            icon="clipboard"
            title={`Subject Assignments (${assignments.length})`}
            action={<Button label="Open Assignments" variant="tertiary" size="compact" onPress={() => onSelectTab('assignments')} />}
          />
          <RowList>
            {assignments.slice(0, 3).map((a) => (
              <Tap
                key={a.id}
                role="link"
                label={a.title}
                onPress={() =>
                  router.push(
                    (a.state === 'graded'
                      ? { pathname: '/learn/assignments/[id]/feedback', params: { id: a.id } }
                      : { pathname: '/learn/assignments/[id]', params: { id: a.id } }) as Href,
                  )
                }
                style={st.simpleRow}
                hoverStyle={st.hoverSoft}>
                <Icon name="clipboard" size={IconSize.inline} color={Maple.blue} />
                <View style={st.grow}>
                  <Type role="label">{a.title}</Type>
                  <Type role="meta">{a.detail}</Type>
                </View>
                <Badge label={a.badge} tone={a.state === 'graded' ? 'good' : 'warning'} />
              </Tap>
            ))}
          </RowList>
        </View>
      ) : null}
    </View>
  );
}

function TopicsIndexView({
  page,
  termGroups,
  selectedTerm,
  onSelectTopic,
}: {
  page: SubjectPage;
  termGroups: ReturnType<typeof groupTopicsByTerm>;
  selectedTerm: 1 | 2 | 3 | null;
  onSelectTopic: (id: number) => void;
}) {
  const visibleGroups = selectedTerm ? termGroups.filter((g) => g.term === selectedTerm) : termGroups;
  return (
    <View style={st.panel}>
      <Heading icon="layers" title="Topics & Terms" />
      <Type role="bodySecondary">
        Select any topic to open its notes, learning outcomes, 7-step learning journey and linked activities.
      </Type>
      {visibleGroups.length === 0 ? (
        <EmptyState
          icon="layers"
          title="No curriculum topics listed yet"
          body="Topics for this subject and class will appear here as soon as they are verified."
        />
      ) : (
        <View style={st.stack}>
          {visibleGroups.map((group) => (
            <View key={group.term} style={st.stack}>
              <Heading
                icon="calendar"
                title={group.label}
                action={<Type role="meta">{plural(group.topics.length, 'topic', 'topics')}</Type>}
              />
              <RowList>
                {group.topics.map((t) => {
                  const status = topicStatus(page, t.id);
                  return (
                    <Tap
                      key={t.id}
                      role="link"
                      label={`Topic ${t.number}: ${t.name}`}
                      hint={statusLabel(status)}
                      onPress={() => onSelectTopic(t.id)}
                      style={st.simpleRow}
                      hoverStyle={st.hoverSoft}>
                      <View style={st.numBadge}>
                        <Type role="label">{String(t.number)}</Type>
                      </View>
                      <View style={st.grow}>
                        <Type role="label">{t.name}</Type>
                        <Type role="meta">{t.strand || group.label}</Type>
                      </View>
                      <StatusMark status={status} />
                      <Icon name="chevronRight" size={IconSize.inline} color={Maple.secondary} />
                    </Tap>
                  );
                })}
              </RowList>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

function ExercisesTabView({
  page,
  topicId,
  onClearTopic,
}: {
  page: SubjectPage;
  topicId: number | null;
  onClearTopic: () => void;
}) {
  const list = topicId
    ? (page.exercises ?? []).filter((e) => e.topic === topicId)
    : page.exercises ?? [];
  return (
    <View style={st.stack}>
      <Heading
        icon="edit"
        title={`Exercises (${list.length})`}
        action={
          topicId ? (
            <Button label="All Topics" variant="secondary" size="compact" onPress={onClearTopic} />
          ) : undefined
        }
      />
      <Type role="bodySecondary">
        Short practice on one learning outcome at a time. Maple marks your answers after submission and shows worked explanations so you can practise with academic integrity.
      </Type>
      {list.length === 0 ? (
        <EmptyState
          icon="edit"
          title="No exercises for this filter yet"
          body={topicId ? 'Try showing all topics to see every exercise in this subject.' : 'Practice exercises appear here once added for your class.'}
          action={topicId ? <Button label="Show All Topics" variant="secondary" size="compact" onPress={onClearTopic} /> : undefined}
        />
      ) : (
        <RowList>
          {list.map((e) => (
            <ExerciseRow key={e.id} exercise={e} />
          ))}
        </RowList>
      )}
    </View>
  );
}

function AssignmentsTabView({
  page,
  assignments,
  filter,
  onFilter,
  topicId,
  topicName,
  onClearTopic,
}: {
  page: SubjectPage;
  assignments: readonly SubjectAssignmentItem[];
  filter: 'all' | 'todo' | 'draft' | 'submitted' | 'graded';
  onFilter: (f: 'all' | 'todo' | 'draft' | 'submitted' | 'graded') => void;
  topicId: number | null;
  topicName: string | null;
  onClearTopic: () => void;
}) {
  const filters: readonly { key: typeof filter; label: string }[] = [
    { key: 'all', label: `All (${assignments.length})` },
    { key: 'todo', label: 'To Do' },
    { key: 'draft', label: 'Draft' },
    { key: 'submitted', label: 'Submitted' },
    { key: 'graded', label: 'Marked' },
  ];

  const rows = assignments.filter((a) => {
    if (filter !== 'all' && a.state !== filter) return false;
    if (topicId !== null && a.topicId !== null && a.topicId !== topicId) return false;
    return true;
  });

  return (
    <View style={st.panel}>
      <Heading
        icon="clipboard"
        title={`${levelLabel(page.subject.level.name)} ${page.subject.name} — Assignments`}
        action={
          <Button
            label="Global Assignments"
            variant="secondary"
            size="compact"
            icon="clipboard"
            onPress={() =>
              router.push({
                pathname: '/learn/assignments',
                params: { subject: page.subject.name },
              } as Href)
            }
          />
        }
      />
      <Type role="bodySecondary">
        All authorized assignments for this subject and class, synchronized with your global Assignments hub.
      </Type>
      <View style={st.filterPills} accessibilityRole="tablist" accessibilityLabel="Which assignments to show">
        {filters.map((f) => {
          const on = filter === f.key;
          return (
            <Tap
              key={f.key}
              role="tab"
              selected={on}
              label={f.label}
              onPress={() => onFilter(f.key)}
              style={[st.chip, on && st.chipOn]}
              hoverStyle={st.hoverSoft}>
              <Type role="meta" tone={on ? 'onDark' : 'default'}>
                {f.label}
              </Type>
            </Tap>
          );
        })}
        {topicName ? (
          <Tap role="button" label="Show all topics" onPress={onClearTopic} style={st.chip} hoverStyle={st.hoverSoft}>
            <Type role="meta">{`${topicName} ×`}</Type>
          </Tap>
        ) : null}
      </View>

      {rows.length === 0 ? (
        <EmptyState
          icon="clipboard"
          title="No assignments match"
          body={`No ${page.subject.name} assignments match this status right now.`}
        />
      ) : (
        <RowList>
          {rows.map((a) => (
            <Tap
              key={a.id}
              role="link"
              label={`${a.title}, ${a.detail}`}
              onPress={() =>
                router.push(
                  (a.state === 'graded'
                    ? { pathname: '/learn/assignments/[id]/feedback', params: { id: a.id } }
                    : { pathname: '/learn/assignments/[id]', params: { id: a.id } }) as Href,
                )
              }
              style={st.simpleRow}
              hoverStyle={st.hoverSoft}>
              <Icon name="clipboard" size={IconSize.inline} color={Maple.blue} />
              <View style={st.grow}>
                <Type role="label">{a.title}</Type>
                <Type role="meta">{`${a.detail} · ${a.marks}`}</Type>
              </View>
              <Badge
                label={a.badge}
                tone={a.state === 'graded' ? 'good' : a.state === 'todo' ? 'warning' : 'info'}
              />
              <Icon name="chevronRight" size={IconSize.inline} color={Maple.secondary} />
            </Tap>
          ))}
        </RowList>
      )}
    </View>
  );
}

function AssessmentsTabView({
  page,
  papers,
}: {
  page: SubjectPage;
  papers: ReturnType<typeof papersFor>;
}) {
  const sat = useSatPapers();
  return (
    <View style={st.panel}>
      <Heading
        icon="doc"
        title={`Assessments & Past Papers (${papers.length})`}
        action={
          <Button
            label="All Past Papers"
            variant="secondary"
            size="compact"
            icon="doc"
            onPress={() => openResource({ kind: 'papers' })}
          />
        }
      />
      <Type role="bodySecondary">
        UNEB past papers, timed examination practice and formative assessments for {levelLabel(page.subject.level.name)} {page.subject.name}.
      </Type>
      {papers.length === 0 ? (
        <EmptyState
          icon="doc"
          title="No past papers for this subject yet"
          body={`Past papers for ${levelLabel(page.subject.level.name)} ${page.subject.name} appear here once published.`}
          action={<Button label="Browse Past Papers" variant="secondary" size="compact" onPress={() => openResource({ kind: 'papers' })} />}
        />
      ) : (
        <RowList>
          {papers.map((p) => (
            <PaperRow key={p.id} paper={p} sat={sat.has(p.id)} />
          ))}
        </RowList>
      )}
    </View>
  );
}

function ProjectsAndIntegrationView({
  page,
  subTab,
  activeProject,
  activeActivity,
  activePractical,
  onSubTab,
}: {
  page: SubjectPage;
  subTab: ProjectsSubTab;
  activeProject: number | null;
  activeActivity: number | null;
  activePractical: number | null;
  onSubTab: (sub: ProjectsSubTab) => void;
}) {
  if (activeProject !== null) {
    return (
      <View style={st.panel}>
        <ProjectWorkspace subjectKey={page.subject.key} project={activeProject} />
      </View>
    );
  }
  if (activeActivity !== null) {
    return (
      <View style={st.panel}>
        <ActivityWorkspace subjectKey={page.subject.key} activity={activeActivity} />
      </View>
    );
  }
  if (activePractical !== null) {
    return (
      <View style={st.panel}>
        <ActivityWorkspace subjectKey={page.subject.key} activity={activePractical} practical />
      </View>
    );
  }

  const subTabs: readonly { key: ProjectsSubTab; label: string; count: number }[] = [
    { key: 'projects', label: 'Project Work', count: (page.projects ?? []).length },
    { key: 'activities', label: 'Activities of Integration', count: (page.activities ?? []).length },
    { key: 'practicals', label: 'Practicals', count: (page.practicals ?? []).length },
  ];

  return (
    <View style={st.panel}>
      <Heading icon="target" title="Projects & Integration" />
      <Type role="bodySecondary">
        Dedicated competency-based learning workspaces: extended Project Work, real-life Activities of Integration and Practical Investigations.
      </Type>
      <View style={st.filterPills} accessibilityRole="tablist" accessibilityLabel="Kinds of project">
        {subTabs.map((t) => {
          const on = subTab === t.key;
          return (
            <Tap
              key={t.key}
              role="tab"
              selected={on}
              label={`${t.label} (${t.count})`}
              onPress={() => onSubTab(t.key)}
              style={[st.chip, on && st.chipOn]}
              hoverStyle={st.hoverSoft}>
              <Type role="meta" tone={on ? 'onDark' : 'default'}>
                {`${t.label} (${t.count})`}
              </Type>
            </Tap>
          );
        })}
      </View>

      {subTab === 'projects' ? (
        (page.projects ?? []).length === 0 ? (
          <EmptyState icon="target" title="No projects yet" body="Project Work briefs for this subject appear here once assigned." />
        ) : (
          <RowList>
            {(page.projects ?? []).map((p) => (
              <ProjectRow key={p.id} project={p} />
            ))}
          </RowList>
        )
      ) : subTab === 'activities' ? (
        (page.activities ?? []).length === 0 ? (
          <EmptyState icon="bulb" title="No Activities of Integration yet" body="Real-life integration scenarios appear here once published." />
        ) : (
          <RowList>
            {(page.activities ?? []).map((a) => (
              <ActivityRow key={a.id} activity={a} />
            ))}
          </RowList>
        )
      ) : (page.practicals ?? []).length === 0 ? (
        <EmptyState icon="flask" title="No Practicals yet" body="Hands-on laboratory and field practicals appear here when applicable." />
      ) : (
        <RowList>
          {(page.practicals ?? []).map((p) => (
            <ActivityRow key={p.id} activity={p} practical />
          ))}
        </RowList>
      )}
    </View>
  );
}

function SubjectProgressView({
  page,
  progressData,
  catalog,
  assignments,
  onOpenItem,
  onSelectTab,
}: {
  page: SubjectPage;
  progressData: ReturnType<typeof useSubjectProgress>['data'] | null;
  catalog: readonly CatalogItem[];
  assignments: readonly SubjectAssignmentItem[];
  onOpenItem: (item: CatalogItem) => void;
  onSelectTab: (tab: WorkspaceTab) => void;
}) {
  const completedLessons = page.lessons.filter((l) => l.done).length;
  const completedAssignments = assignments.filter((a) => a.state === 'graded' || a.state === 'submitted').length;
  const practisedExercises = (page.exercises ?? []).filter((e) => (e.attempts ?? 0) > 0).length;
  const submittedActivities = (page.activities ?? []).filter((a) => Boolean(a.attempt_status)).length;

  const gaps = catalog.filter((c) => !c.completed && (c.category === 'exercises' || c.category === 'notes' || c.category === 'videos')).slice(0, 4);

  return (
    <View style={st.stack}>
      <View style={st.panel}>
        <Heading
          icon="chart"
          title={`${page.subject.name} — My Progress`}
          action={
            <Button
              label="Full Progress Report"
              variant="secondary"
              size="compact"
              onPress={() => router.push({ pathname: '/learn/progress', params: { view: 'subjects', subject: page.subject.key } } as Href)}
            />
          }
        />
        <Type role="bodySecondary">
          Maple distinguishes between opening resources, completing activities and verified competency evidence — reading a page alone never falsely marks a topic as mastered.
        </Type>

        <View style={st.progGrid}>
          <ProgressMetric title="Lessons Attended" value={`${completedLessons}/${page.lessons.length}`} ratio={page.lessons.length > 0 ? completedLessons / page.lessons.length : 0} />
          <ProgressMetric title="Assignments Completed" value={`${completedAssignments}/${assignments.length}`} ratio={assignments.length > 0 ? completedAssignments / assignments.length : 0} />
          <ProgressMetric title="Exercises Practised" value={`${practisedExercises}/${(page.exercises ?? []).length}`} ratio={(page.exercises ?? []).length > 0 ? practisedExercises / (page.exercises ?? []).length : 0} />
          <ProgressMetric title="Activities of Integration" value={`${submittedActivities}/${(page.activities ?? []).length}`} ratio={(page.activities ?? []).length > 0 ? submittedActivities / (page.activities ?? []).length : 0} />
        </View>
      </View>

      {progressData && progressData.topics.length > 0 ? (
        <View style={st.panel}>
          <Heading icon="layers" title="Topic Evidence & Learning Outcomes" />
          <RowList>
            {progressData.topics.map((t) => (
              <View key={t.id} style={st.simpleRow}>
                <View style={st.grow}>
                  <Type role="label">{t.name}</Type>
                  <Type role="meta">{`${t.outcomes.of} learning outcomes tracked`}</Type>
                </View>
                <Button
                  label="Study Topic"
                  variant="secondary"
                  size="compact"
                  onPress={() => router.setParams({ tab: 'topics', topic: String(t.id) })}
                />
              </View>
            ))}
          </RowList>
        </View>
      ) : null}

      {gaps.length > 0 ? (
        <View style={st.panel}>
          <Heading
            icon="bulb"
            title="Recommended Next Steps"
            action={<Button label="All Exercises" variant="tertiary" size="compact" onPress={() => onSelectTab('exercises')} />}
          />
          <RowList>
            {gaps.map((item) => (
              <Tap
                key={item.id}
                role="link"
                label={`${item.title}, ${item.ctaLabel}`}
                onPress={() => onOpenItem(item)}
                style={st.simpleRow}
                hoverStyle={st.hoverSoft}>
                <Icon name={item.icon} size={IconSize.inline} color={Maple.blue} />
                <View style={st.grow}>
                  <Type role="label" lines={1}>
                    {item.title}
                  </Type>
                  <Type role="meta" lines={1}>
                    {`${item.typeLabel} · ${item.meta}`}
                  </Type>
                </View>
                <Badge label={item.ctaLabel} tone="info" />
              </Tap>
            ))}
          </RowList>
        </View>
      ) : null}
    </View>
  );
}

function ProgressMetric({ title, value, ratio }: { title: string; value: string; ratio: number }) {
  return (
    <View style={st.progCard}>
      <Type role="meta">{title}</Type>
      <Type role="sectionTitle">{value}</Type>
      <ProgressBar label={`${title}: ${value}`} value={Number.isFinite(ratio) ? ratio : 0} />
    </View>
  );
}

const LEFT_COL_WIDTH = 232;
const RIGHT_COL_WIDTH = 256;

const st = StyleSheet.create({
  workspace: { gap: Space.sm },
  workspaceDesk: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.sm },
  leftCol: { width: LEFT_COL_WIDTH, flexShrink: 0 },
  centerCol: { flex: 1, minWidth: 0, gap: Space.sm },
  rightCol: { width: RIGHT_COL_WIDTH, flexShrink: 0 },
  stack: { gap: Space.md },
  panel: {
    backgroundColor: Maple.white,
    borderWidth: 1,
    borderColor: Maple.border,
    borderRadius: Radii.panel,
    padding: Space.md,
    gap: Space.sm,
  },
  grow: { flex: 1, minWidth: 0, gap: 2 },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  roadTerm: { gap: Space.xs },
  topicChips: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  topicChip: {
    paddingVertical: Space.xs,
    paddingHorizontal: Space.sm,
    borderRadius: Radii.controlLarge,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
  },
  simpleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    paddingVertical: Space.sm,
    paddingHorizontal: Space.md,
    borderBottomWidth: 1,
    borderBottomColor: Maple.border,
  },
  numBadge: {
    width: Space.xl,
    height: Space.xl,
    borderRadius: Radii.control,
    backgroundColor: Maple.blueSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterPills: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  chip: {
    paddingVertical: Space.xs,
    paddingHorizontal: Space.sm,
    borderRadius: Radii.controlLarge,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
  },
  chipOn: { backgroundColor: Maple.blue, borderColor: Maple.blue },
  progGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm },
  progCard: {
    flexGrow: 1,
    flexBasis: 180,
    padding: Space.sm,
    borderRadius: Radii.card,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
    gap: Space.xs,
  },
  settingsBody: { gap: Space.md },
  settingRow: { gap: Space.xxs },
  settingActions: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  hoverSoft: { backgroundColor: Maple.blueSoft },
});
