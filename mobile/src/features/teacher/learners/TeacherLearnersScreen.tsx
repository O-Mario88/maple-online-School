/**
 * Teacher Mastery Heatmap & 1-Click Intervention Centre (/teach/learners).
 * Standardized to match the learner side's smaller typography (<Type> / TypeScale),
 * Space, Radii, Tap, Button, Panel, Sheet, and unified white top-bar / sidebar chrome.
 */
import { router } from 'expo-router';
import { type ComponentRef, type ReactNode, useMemo, useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { ScrollHost, useNextInSight } from '@/components/shell/bring-into-view';
import { PageScroll } from '@/components/shell/PageScroll';
import {
  Badge,
  Button,
  EmptyState,
  ErrorText,
  Field,
  Loading,
  Tap,
  Type,
  useShell,
  useStandardPage,
} from '@/components/ui';
import { useOpenTabInView } from '@/components/ui/open-tab-in-view';
import { Sheet } from '@/components/ui/Sheet';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { Palette } from '@/constants/palette';
import { Panel } from '@/features/learner/home/DashboardKit';
import { SectionTabs } from '@/features/learner/frame/SectionTabs';
import { viewedProgressHref } from '@/features/learner/progress/ViewedProgressScreen';
import { MyReviews } from '@/features/promotion/PromotionReviewCard';
import { SelectBox } from '@/features/teacher/marking/marking-parts';
import { bandOf, CARRY_ON_FROM } from '@/lib/bands';
import { PAGE_TITLE } from '@/lib/fonts/type';
import { PAGE_GUTTER, PAGE_MAX_WIDTH } from '@/lib/layout';
import { toast } from '@/lib/toast';
import type { MasteryHeatmap } from '@/mock/teacher-learners';

import {
  useCreateCohort,
  useCreateInterventions,
  useTeacherLearnersApi,
  useUpsertMasteryScore,
} from './learners-api';
import {
  buildMatrixCsv,
  filterStudents,
  formatShortDate,
  fromApi,
  fromMock,
  initialsOf,
  interventionKindLabel,
  lowestCompetencies,
  matrixWidth,
  scoreTier,
  statusLabel,
  type CohortColorKey,
  type CompetencyItem,
  type HeatTier,
  type MasteryStudent,
  type MasteryViewModel,
  type StatusFilter,
} from './learners-data';
import { LearnerGaps } from './LearnerGaps';
import { LiveAssessmentsTab, SampleAssessmentsTab, type SampleResults } from './results/AssessmentsTab';
import { LiveOutcomesTab, type SampleOutcomes, SampleOutcomesTab } from './results/OutcomesTab';
import { LiveHelpsTab, type SampleHelps, SampleHelpsTab } from './results/HelpsTab';
import { LiveSupportTab, type SampleSupport, SampleSupportTab } from './results/SupportTab';
import { STUDENTS_TABS, type StudentsAt, useStudentsTabs } from './students-tabs';
import {
  commonGaps,
  commonGapsWords,
  learnersNeeding,
  namesOf,
  packHolds,
  packLines,
  parentDraft,
  reachedWords,
  topicStanding,
  type NotSent,
} from './support-words';
import { TeacherSupportCasePanel } from './TeacherSupportCasePanel';

type MainTab = 'heatmap' | 'competencies' | 'interventions' | 'parents';
type DrawerTab = 'overview' | 'gaps' | 'interventions' | 'history';

const TIER_STYLES: Readonly<Record<HeatTier, { bg: string; fg: string }>> = {
  darkGreen: { bg: Maple.success, fg: Palette.green950 },
  lightGreen: { bg: Palette.green300c, fg: Palette.teal950 },
  yellow: { bg: Palette.yellow300, fg: Palette.orange900 },
  red: { bg: Palette.red300e, fg: Maple.errorText },
  none: { bg: Maple.canvas, fg: Maple.muted },
};

const COHORT_DOTS: Readonly<Record<CohortColorKey, string>> = {
  blue: Maple.blue,
  green: Maple.successText,
  amber: Maple.warning,
  red: Maple.error,
};

function overallColor(score: number | null): { fg: string; bar: string } {
  const band = bandOf(score);
  if (band === 'unknown') return { fg: Maple.muted, bar: Maple.border };
  if (band === 'practice') return { fg: Maple.warningText, bar: Maple.warning };
  return band === 'reteach' ? { fg: Maple.error, bar: Maple.error } : { fg: Maple.successText, bar: Maple.successText };
}

function statusBadgeTone(status: MasteryStudent['status']): 'good' | 'warning' | 'danger' | 'neutral' {
  if (status === 'on_track') return 'good';
  if (status === 'needs_support') return 'warning';
  if (status === 'at_risk') return 'danger';
  return 'neutral';
}

const TAB_SAYS = {
  assessments: 'Every test, assignment, paper, activity, project and exercise your classes did',
  outcomes: 'How your classes stand on each topic, its outcomes and the learners behind them',
  support: 'Everything you have set for your learners, and where each one stands',
  helps: 'How marks stood before and after each kind of study you and your colleagues set',
} as const;

export function LiveTeacherLearnersScreen() {
  const at = useStudentsTabs();
  const [cohortId, setCohortId] = useState<number | undefined>(undefined);
  const query = useTeacherLearnersApi(cohortId);
  const createCohort = useCreateCohort();
  const createInterventions = useCreateInterventions();
  const upsertScore = useUpsertMasteryScore();

  if (query.isPending && !query.data) {
    return (
      <PageScroll style={styles.scroll} contentContainerStyle={styles.container}>
        <Loading label="Loading class mastery heatmap" />
      </PageScroll>
    );
  }

  if (query.isError && !query.data) {
    return (
      <PageScroll style={styles.scroll} contentContainerStyle={styles.container}>
        <Panel>
          <ErrorText message={query.error.message} />
          <View style={styles.retryRow}>
            <Button label="Try again" onPress={() => void query.refetch()} />
          </View>
        </Panel>
      </PageScroll>
    );
  }

  const vm = fromApi(query.data);

  return (
    <TeacherLearnersBoard
      vm={vm}
      at={at}
      assessments={<LiveAssessmentsTab {...at.results} />}
      outcomes={<LiveOutcomesTab {...at.topics} />}
      support={<LiveSupportTab {...at.support} />}
      helps={<LiveHelpsTab {...at.helps} />}
      busy={createCohort.isPending || createInterventions.isPending || upsertScore.isPending}
      onSkillTree={(st) => router.push(viewedProgressHref(st.id, st.name))}
      reviews={{ top: <MyReviews at="top" />, foot: <MyReviews at="foot" /> }}
      onSelectCohort={(id) => setCohortId(id)}
      onCreateCohort={async (input) => {
        const created = await createCohort.mutateAsync(input);
        setCohortId(created.id);
        toast(`Created "${created.title}".`);
      }}
      onLogIntervention={async (input) => {
        const { not_sent } = await createInterventions.mutateAsync(input);
        return not_sent;
      }}
      onUpdateScore={async (input) => {
        await upsertScore.mutateAsync(input);
        toast('Mastery score updated.');
      }}
    />
  );
}

export function SampleTeacherLearnersScreen({ m, results }: { m: MasteryHeatmap; results?: SampleResults & SampleOutcomes & SampleSupport & SampleHelps }) {
  const at = useStudentsTabs();
  const base = useMemo(() => fromMock(m), [m]);
  const [activeCohortId, setActiveCohortId] = useState<number>(base.activeCohort?.id ?? 1);
  const [localInts, setLocalInts] = useState(base.interventions);
  const [scoreOverrides, setScoreOverrides] = useState<Record<string, number | null>>({});

  const vm = useMemo<MasteryViewModel>(() => {
    const activeCohort = base.cohorts.find((c) => c.id === activeCohortId) ?? base.activeCohort;
    const students = base.students.map((st) => {
      const nextScores = st.scores.map((sc, idx) => {
        const compId = base.competencies[idx]?.id ?? idx + 1;
        const key = `${st.id}:${compId}`;
        return key in scoreOverrides ? scoreOverrides[key] : sc;
      });
      return { ...st, scores: nextScores };
    });
    return { ...base, activeCohort, students, interventions: localInts };
  }, [activeCohortId, base, localInts, scoreOverrides]);

  return (
    <TeacherLearnersBoard
      vm={vm}
      at={at}
      assessments={results ? <SampleAssessmentsTab {...at.results} sample={results} /> : null}
      outcomes={results ? <SampleOutcomesTab {...at.topics} sample={results} /> : null}
      support={results ? <SampleSupportTab {...at.support} sample={results} /> : null}
      helps={results ? <SampleHelpsTab {...at.helps} sample={results} /> : null}
      busy={false}
      onSelectCohort={setActiveCohortId}
      onCreateCohort={async (input) => {
        toast(`Preview mode: sign in to save "${input.title}" to Postgres.`);
      }}
      onLogIntervention={async (input) => {
        const now = new Date().toISOString();
        const added = input.student_ids.map((sid, i) => ({
          id: Date.now() + i,
          cohortId: input.cohort_id,
          studentId: sid,
          studentName: vm.students.find((s) => s.id === sid)?.name ?? 'Student',
          kind: input.kind,
          summary: input.summary,
          competencyLabel: input.competency_label ?? '',
          groupName: input.group_name ?? '',
          includeVideo: Boolean(input.include_video),
          includeQuestions: Boolean(input.include_questions),
          autoAssign: Boolean(input.auto_assign),
          createdAt: now,
        }));
        setLocalInts((prev) => [...added, ...prev]);
        return [];
      }}
      onUpdateScore={async (input) => {
        setScoreOverrides((prev) => ({
          ...prev,
          [`${input.student_id}:${input.competency_id}`]: input.score,
        }));
        toast('Updated preview score.');
      }}
    />
  );
}

/** The top of the learner's panel. On a phone it is far below the heatmap, so a press on a learner goes to it. */
function PanelTop({ presses, follow }: { presses: number; follow: boolean }) {
  const place = useNextInSight(presses, true, follow);
  return <View ref={place} collapsable={false} />;
}

interface BoardProps {
  vm: MasteryViewModel;
  at: StudentsAt;
  /** What the Assessments tab holds. */
  assessments: ReactNode;
  outcomes: ReactNode;
  support: ReactNode;
  helps: ReactNode;
  busy: boolean;
  /** Opens the learner's Skill Tree and progress, read-only; the real app only. */
  onSkillTree?: (student: { id: number; name: string }) => void;
  /** The teacher's own class's promotion review, in the year's last term: over the page while it is theirs to do. */
  reviews?: { readonly top: ReactNode; readonly foot: ReactNode };
  onSelectCohort: (id: number) => void;
  onCreateCohort: (input: { title: string; term: string; color_key: CohortColorKey; class_id?: number }) => Promise<void>;
  onLogIntervention: (input: {
    cohort_id: number;
    student_ids: number[];
    kind: 'intervention_pack' | 'parent_update' | 'small_group' | 'check_in';
    summary: string;
    competency_label?: string;
    topic_id?: number;
    group_name?: string;
    include_video?: boolean;
    include_questions?: boolean;
    auto_assign?: boolean;
  }) => Promise<readonly NotSent[]>;
  onUpdateScore: (input: {
    cohort_id: number;
    student_id: number;
    competency_id: number;
    score: number | null;
  }) => Promise<void>;
}

function TeacherLearnersBoard({
  vm,
  at,
  assessments,
  outcomes,
  support,
  helps,
  busy,
  onSelectCohort,
  onCreateCohort,
  onLogIntervention,
  onUpdateScore,
  onSkillTree,
  reviews,
}: BoardProps) {
  const page = useStandardPage();
  const { wide } = useShell();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [mainTab, setMainTab] = useState<MainTab>('heatmap');
  const [strip, placed] = useOpenTabInView(mainTab);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>('overview');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  /** Counts the presses on a learner, so their panel comes into view each time, the same learner's too. */
  const [presses, setPresses] = useState(0);
  const inspect = (id: number) => {
    setSelectedId(id);
    setPresses((n) => n + 1);
  };
  const [checkedIds, setCheckedIds] = useState<Record<number, boolean>>({});
  const [packOpts, setPackOpts] = useState({ video: true, questions: true, autoAssign: true });

  const [cohortSheetOpen, setCohortSheetOpen] = useState(false);
  const [cohortTitle, setCohortTitle] = useState('');
  // Null until the teacher types one: a class goes by its school's term.
  const [typedTerm, setTypedTerm] = useState<string | null>(null);
  const [classId, setClassId] = useState<number | null>(null);
  const cohortClass = vm.classes.find((c) => c.id === classId) ?? vm.classes[0];
  const cohortTerm = typedTerm ?? (cohortClass?.term || vm.term);
  const recorded = vm.activeCohort?.recorded ?? false;
  const [cohortColor, setCohortColor] = useState<CohortColorKey>('blue');
  const [cohortError, setCohortError] = useState<string | null>(null);

  const [parentSheetOpen, setParentSheetOpen] = useState(false);
  const [parentMessage, setParentMessage] = useState('');
  const [parentError, setParentError] = useState<string | null>(null);

  const [groupSheetOpen, setGroupSheetOpen] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupComp, setGroupComp] = useState('');
  const [groupTopic, setGroupTopic] = useState<number | null>(null);
  const [groupStudents, setGroupStudents] = useState<readonly MasteryStudent[]>([]);
  const [groupError, setGroupError] = useState<string | null>(null);

  const [scoreEdit, setScoreEdit] = useState<{
    student: MasteryStudent;
    comp: CompetencyItem;
    value: string;
  } | null>(null);
  const [scoreError, setScoreError] = useState<string | null>(null);

  const filteredStudents = useMemo(
    () => filterStudents(vm.students, query, statusFilter),
    [vm.students, query, statusFilter],
  );

  const selectedStudent = useMemo(() => {
    if (selectedId !== null) {
      const found = vm.students.find((s) => s.id === selectedId);
      if (found) return found;
    }
    return vm.students.find((s) => s.status !== 'on_track') ?? vm.students[0] ?? null;
  }, [selectedId, vm.students]);

  const checkedList = useMemo(
    () => vm.students.filter((s) => checkedIds[s.id]),
    [checkedIds, vm.students],
  );

  const targetStudents = checkedList.length > 0 ? checkedList : selectedStudent ? [selectedStudent] : [];
  const targetLabel =
    targetStudents.length > 1
      ? `${targetStudents.length} selected students`
      : targetStudents[0]?.name ?? 'this student';

  // For one learner of a school class the pack is what Maple holds on their own gap.
  const onePack = recorded && targetStudents.length === 1 ? targetStudents[0].pack : null;
  const lines = onePack ? packLines(onePack) : null;
  const nothingToSend = recorded && targetStudents.length === 1 && !packHolds(onePack, packOpts);
  const packAbout = !recorded || targetStudents.length !== 1 ? selectedStudent?.weakestCompetency : onePack?.topic;

  const weakestTwo = useMemo(() => lowestCompetencies(vm.competencies, 2), [vm.competencies]);

  const studentInterventions = useMemo(
    () => (selectedStudent ? vm.interventions.filter((i) => i.studentId === selectedStudent.id) : []),
    [selectedStudent, vm.interventions],
  );

  const parentUpdates = useMemo(
    () => vm.interventions.filter((i) => i.kind === 'parent_update'),
    [vm.interventions],
  );

  async function handleExportCsv() {
    const csv = buildMatrixCsv(vm);
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const slug = (vm.activeCohort?.title ?? 'mastery').toLowerCase().replace(/[^a-z0-9]+/g, '-');
      a.download = `${slug}-mastery.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast('Downloaded mastery matrix CSV.');
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(csv);
      toast('Copied mastery matrix CSV to clipboard.');
      return;
    }
    toast(`Prepared CSV export for ${vm.students.length} students.`);
  }

  async function handleSendPack() {
    if (!vm.activeCohort || targetStudents.length === 0) return;
    const focus = targetStudents[0]?.weakestCompetency || weakestTwo[0]?.label || 'Core Competencies';
    const pieces = [
      packOpts.video ? 'remedial video' : null,
      packOpts.questions ? '5 practice questions' : null,
      packOpts.autoAssign ? 'auto-assigned' : null,
    ].filter(Boolean);
    const summary = `Sent ${focus} Intervention Pack (${pieces.join(', ') || 'targeted support'}).`;
    try {
      const missed = await onLogIntervention({
        cohort_id: vm.activeCohort.id,
        student_ids: targetStudents.map((s) => s.id),
        kind: 'intervention_pack',
        summary,
        competency_label: focus,
        include_video: packOpts.video,
        include_questions: packOpts.questions,
        auto_assign: packOpts.autoAssign,
      });
      const reached = targetStudents.filter((s) => !missed.some((m) => m.student_id === s.id));
      setCheckedIds({});
      toast(reachedWords(`Sent Intervention Pack to ${namesOf(reached)}.`, missed, targetStudents));
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not send intervention pack.');
    }
  }

  function openParentSheet() {
    if (targetStudents.length === 0) return;
    setParentMessage(parentDraft(targetStudents, weakestTwo[0]?.label ?? ''));
    setParentError(null);
    setParentSheetOpen(true);
  }

  async function submitParentUpdate() {
    if (!vm.activeCohort || targetStudents.length === 0) return;
    if (!parentMessage.trim()) {
      setParentError('Enter an update note for the parent or guardian.');
      return;
    }
    setParentError(null);
    try {
      const missed = await onLogIntervention({
        cohort_id: vm.activeCohort.id,
        student_ids: targetStudents.map((s) => s.id),
        kind: 'parent_update',
        summary: parentMessage.trim(),
        competency_label: targetStudents.length === 1 ? targetStudents[0].weakestCompetency : '',
      });
      const reached = targetStudents.filter((s) => !missed.some((m) => m.student_id === s.id));
      setParentSheetOpen(false);
      setCheckedIds({});
      toast(reachedWords(`Sent to the parents of ${namesOf(reached)}.`, missed, targetStudents));
    } catch (e) {
      setParentError(e instanceof Error ? e.message : 'Could not send parent update.');
    }
  }

  /** From a learner, the group is for them; from the class or a topic, for whoever needs that topic. */
  function openGroupSheet(on?: CompetencyItem) {
    const own = targetStudents[0]?.pack?.topicId;
    const topic =
      on ??
      vm.competencies.find((c) => c.id === own) ??
      vm.competencies.find((c) => c.label === targetStudents[0]?.weakestCompetency) ??
      weakestTwo[0] ??
      commonGaps(vm)[0]?.topic ??
      vm.competencies[0];
    const needing = on ? learnersNeeding(vm, on) : [];
    setGroupStudents(needing.length > 0 ? needing : targetStudents);
    pickGroupTopic(topic);
    setGroupError(null);
    setGroupSheetOpen(true);
  }

  function pickGroupTopic(topic: CompetencyItem | undefined) {
    setGroupError(null);
    setGroupTopic(topic?.id ?? null);
    setGroupComp(topic?.label ?? '');
    setGroupName(topic ? `${topic.label} Support Group` : '');
  }

  async function submitSmallGroup() {
    if (!vm.activeCohort || groupStudents.length === 0) return;
    if (!groupName.trim()) {
      setGroupError('Enter a name for the intervention group.');
      return;
    }
    setGroupError(null);
    try {
      const missed = await onLogIntervention({
        cohort_id: vm.activeCohort.id,
        student_ids: groupStudents.map((s) => s.id),
        kind: 'small_group',
        summary: `Added to ${groupName.trim()} (${groupComp.trim() || 'Targeted Support'}).`,
        competency_label: groupComp.trim(),
        ...(recorded && groupTopic !== null ? { topic_id: groupTopic } : {}),
        group_name: groupName.trim(),
      });
      setGroupSheetOpen(false);
      setCheckedIds({});
      const joined = groupStudents.filter((s) => !missed.some((m) => m.student_id === s.id));
      toast(reachedWords(`Added ${namesOf(joined)} to ${groupName.trim()}.`, missed, groupStudents));
    } catch (e) {
      setGroupError(e instanceof Error ? e.message : 'Could not add to intervention group.');
    }
  }

  async function submitNewCohort() {
    if (!cohortTitle.trim()) {
      setCohortError('Enter a class name.');
      return;
    }
    setCohortError(null);
    try {
      await onCreateCohort({
        title: cohortTitle.trim(),
        term: cohortTerm.trim(),
        color_key: cohortColor,
        class_id: cohortClass?.id,
      });
      setCohortTitle('');
      setTypedTerm(null);
      setCohortSheetOpen(false);
    } catch (e) {
      setCohortError(e instanceof Error ? e.message : 'Could not create cohort.');
    }
  }

  async function submitScoreEdit(clearScore: boolean) {
    if (!vm.activeCohort || !scoreEdit) return;
    let parsed: number | null = null;
    if (!clearScore) {
      const n = Number(scoreEdit.value.trim());
      if (!Number.isFinite(n) || n < 0 || n > 100) {
        setScoreError('Enter a score from 0 to 100.');
        return;
      }
      parsed = Math.round(n);
    }
    setScoreError(null);
    try {
      await onUpdateScore({
        cohort_id: vm.activeCohort.id,
        student_id: scoreEdit.student.id,
        competency_id: scoreEdit.comp.id,
        score: parsed,
      });
      setScoreEdit(null);
    } catch (e) {
      setScoreError(e instanceof Error ? e.message : 'Could not update score.');
    }
  }

  const allVisibleChecked = filteredStudents.length > 0 && filteredStudents.every((s) => checkedIds[s.id]);
  const toggleAllVisible = () => {
    if (allVisibleChecked) {
      setCheckedIds({});
    } else {
      const next: Record<number, boolean> = {};
      for (const s of filteredStudents) next[s.id] = true;
      setCheckedIds(next);
    }
  };

  const kpiCards: readonly {
    key: StatusFilter;
    label: string;
    value: number;
    pct: string;
    color: string;
    bg: string;
    icon: 'people' | 'check' | 'info' | 'alert' | 'help';
  }[] = [
    {
      key: 'all',
      label: 'Total Students',
      value: vm.kpis.total,
      pct: '100%',
      color: Maple.blue,
      bg: Maple.blueSelected,
      icon: 'people',
    },
    {
      key: 'on_track',
      label: 'On Track',
      value: vm.kpis.onTrack,
      pct: vm.kpis.total ? `${Math.round((vm.kpis.onTrack / vm.kpis.total) * 100)}%` : '0%',
      color: Maple.successText,
      bg: Maple.successSoft,
      icon: 'check',
    },
    {
      key: 'needs_support',
      label: 'Needs Support',
      value: vm.kpis.needsSupport,
      pct: vm.kpis.total ? `${Math.round((vm.kpis.needsSupport / vm.kpis.total) * 100)}%` : '0%',
      color: Maple.warningText,
      bg: Maple.warningSoft,
      icon: 'info',
    },
    {
      key: 'at_risk',
      label: 'At Risk',
      value: vm.kpis.atRisk,
      pct: vm.kpis.total ? `${Math.round((vm.kpis.atRisk / vm.kpis.total) * 100)}%` : '0%',
      color: Maple.error,
      bg: Maple.errorSoft,
      icon: 'alert',
    },
    {
      key: 'no_data',
      label: 'Not Enough Data',
      value: vm.kpis.noData,
      pct: vm.kpis.total ? `${Math.round((vm.kpis.noData / vm.kpis.total) * 100)}%` : '0%',
      color: Maple.secondary,
      bg: Maple.canvas,
      icon: 'help',
    },
  ];

  return (
    <PageScroll ref={scroll} style={styles.scroll} contentContainerStyle={[styles.container, page.box]}>
      {/* Page Header */}
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <Text style={[page.title, styles.pageTitle]} {...PAGE_TITLE}>
            Class Mastery Heatmap
          </Text>
          <Type role="meta">
            {at.tab !== 'overview'
              ? TAB_SAYS[at.tab]
              : vm.activeCohort
                ? `${vm.activeCohort.title} · ${vm.activeCohort.term} · ${vm.kpis.total} students`
                : 'Track curriculum competencies and send 1-click learner interventions'}
          </Type>
        </View>
        {at.tab === 'overview' ? (
          <View style={styles.headerActions}>
            <Button
              label="Export CSV"
              icon="download"
              variant="secondary"
              compact
              onPress={() => void handleExportCsv()}
            />
            <Button
              label="New Cohort"
              icon="plus"
              compact
              onPress={() => {
                setCohortError(null);
                setCohortSheetOpen(true);
              }}
            />
          </View>
        ) : null}
      </View>

      <SectionTabs name="Students pages" tabs={STUDENTS_TABS} open={at.tab} onOpen={(t) => at.onTab(t.key)} />

      {at.tab === 'assessments' ? assessments : at.tab === 'outcomes' ? outcomes : at.tab === 'support' ? support : at.tab === 'helps' ? helps : (
        <>
          {reviews?.top}

          {/* Cohort Switcher Strip */}
          {vm.cohorts.length > 0 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.cohortRow}>
              {vm.cohorts.map((coh) => {
                const on = vm.activeCohort?.id === coh.id;
                return (
                  <Tap
                    key={coh.id}
                    label={`Switch class cohort to ${coh.title}`}
                    selected={on}
                    onPress={() => {
                      onSelectCohort(coh.id);
                      setSelectedId(null);
                      setCheckedIds({});
                      setStatusFilter('all');
                    }}
                    style={[styles.cohortPill, on && styles.cohortPillOn]}>
                    <View style={[styles.cohortDot, { backgroundColor: COHORT_DOTS[coh.colorKey] }]} />
                    <Text style={[TypeScale.label, { color: on ? Maple.blue : Maple.navy }]}>{coh.title}</Text>
                    <Text style={[TypeScale.meta, { color: on ? Maple.blue : Maple.muted }]}>{coh.studentCount}</Text>
                  </Tap>
                );
              })}
            </ScrollView>
          ) : null}

          {!vm.activeCohort ? (
            <Panel>
              <EmptyState
                icon="people"
                title="No class cohorts yet"
                body="Create your first class cohort to start tracking competency mastery and 1-click interventions."
                action={
                  <Button
                    label="Create your first cohort"
                    icon="plus"
                    onPress={() => setCohortSheetOpen(true)}
                  />
                }
              />
            </Panel>
          ) : (
            <>
              {/* KPI Strip (clickable filters) */}
              <View style={[styles.kpiGrid, wide && styles.kpiGridWide]}>
                {kpiCards.map((k) => {
                  const active = statusFilter === k.key && k.key !== 'all';
                  return (
                    <Tap
                      key={k.key}
                      label={`Filter by ${k.label}`}
                      selected={active}
                      onPress={() => setStatusFilter((prev) => (prev === k.key ? 'all' : k.key))}
                      style={[styles.kpiCard, wide && styles.kpiCardWide, active && styles.kpiCardOn]}>
                      <View style={[styles.kpiIconBox, { backgroundColor: k.bg }]}>
                        <Icon name={k.icon} size={16} color={k.color} />
                      </View>
                      <View style={styles.kpiText}>
                        <Type role="sectionTitle">{k.value}</Type>
                        <Type role="meta" lines={wide ? 1 : undefined}>
                          {k.label} ({k.pct})
                        </Type>
                      </View>
                    </Tap>
                  );
                })}
              </View>

              {/* Main 2-column Workspace (Center Matrix + Right Intervention Drawer) */}
              <View style={[styles.workspace, wide && styles.workspaceWide]}>
                <View style={styles.mainCol}>
                  <Panel style={styles.mainPanel}>
                    {/* Sub-tabs + Search */}
                    <View testID="students-toolbar" style={[styles.toolbarRow, !wide && styles.toolbarPhone]}>
                      <ScrollView ref={strip} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabList}>
                        {(
                          [
                            { id: 'heatmap', label: 'Mastery Heatmap' },
                            { id: 'competencies', label: 'Competency Analysis' },
                            { id: 'interventions', label: `Interventions (${vm.interventions.length})` },
                            { id: 'parents', label: `Parent Updates (${parentUpdates.length})` },
                          ] as const
                        ).map((t) => {
                          const on = mainTab === t.id;
                          return (
                            <Tap
                              key={t.id}
                              role="tab"
                              label={t.label}
                              selected={on}
                              onPress={() => setMainTab(t.id)}
                              onLayout={placed(t.id)}
                              style={[styles.tabBtn, on && styles.tabBtnOn]}>
                              <Text style={[TypeScale.label, { color: on ? Maple.blue : Maple.muted }]}>{t.label}</Text>
                            </Tap>
                          );
                        })}
                      </ScrollView>

                      {mainTab === 'heatmap' ? (
                        <View style={[styles.searchWrap, !wide && styles.searchPhone]}>
                          <Icon name="search" size={14} color={Maple.muted} />
                          <TextInput
                            value={query}
                            onChangeText={setQuery}
                            placeholder="Search students..."
                            placeholderTextColor={Maple.muted}
                            accessibilityLabel="Search students"
                            style={styles.searchInput}
                          />
                          {query ? (
                            <Tap label="Clear student search" onPress={() => setQuery('')}>
                              <Icon name="close" size={13} color={Maple.muted} />
                            </Tap>
                          ) : null}
                        </View>
                      ) : null}
                    </View>

                    {/* Bulk Selection Banner */}
                    {checkedList.length > 0 ? (
                      <View style={styles.bulkBar}>
                        <Text style={[TypeScale.label, { color: Maple.blue }]}>
                          {checkedList.length} selected for bulk intervention
                        </Text>
                        <View style={styles.bulkActions}>
                          <Button label="Send Pack" compact onPress={() => void handleSendPack()} busy={busy} />
                          <Button label="Add to Group" compact variant="secondary" onPress={() => openGroupSheet()} />
                          <Tap label="Clear selection" onPress={() => setCheckedIds({})} style={styles.clearLink}>
                            <Type role="meta">Clear</Type>
                          </Tap>
                        </View>
                      </View>
                    ) : null}

                    {/* TAB 1: MASTERY HEATMAP */}
                    {mainTab === 'heatmap' ? (
                      <View style={styles.tabBody}>
                        {statusFilter !== 'all' ? (
                          <View style={styles.filterNotice}>
                            <Type role="meta">
                              Showing: {statusLabel(statusFilter)} ({filteredStudents.length})
                            </Type>
                            <Tap label="Show all students" onPress={() => setStatusFilter('all')}>
                              <Text style={[TypeScale.meta, { color: Maple.blue }]}>Show all</Text>
                            </Tap>
                          </View>
                        ) : null}

                        <ScrollView
                          horizontal
                          showsHorizontalScrollIndicator={true}
                          contentContainerStyle={styles.matrixScrollContent}>
                          <View testID="heatmap-table" style={[styles.matrixTable, { width: matrixWidth(vm.competencies.length) }]}>
                            <View style={styles.matrixHeaderRow}>
                              <Tap
                                role="checkbox"
                                label="Select all visible students"
                                checked={allVisibleChecked}
                                onPress={toggleAllVisible}
                                style={styles.colCheck}>
                                <View style={[styles.checkbox, allVisibleChecked && styles.checkboxOn]}>
                                  {allVisibleChecked ? <Icon name="check" size={11} color={Maple.surface} /> : null}
                                </View>
                              </Tap>

                              <View style={styles.colStudent}>
                                <Type role="meta">Students ({filteredStudents.length})</Type>
                              </View>

                              {vm.competencies.map((comp) => (
                                <View key={comp.id} style={styles.colComp}>
                                  <Type role="meta" lines={2} style={styles.compHeaderText}>
                                    {comp.label}
                                  </Type>
                                </View>
                              ))}

                              <View style={styles.colOverall}>
                                <Type role="meta">Overall</Type>
                              </View>
                            </View>

                            {filteredStudents.length === 0 ? (
                              <View style={styles.emptyTable}>
                                <Type role="meta">No students match the current filter.</Type>
                              </View>
                            ) : (
                              filteredStudents.map((st) => {
                                const isSelected = selectedStudent?.id === st.id;
                                const isChecked = Boolean(checkedIds[st.id]);
                                const tone = overallColor(st.overall);
                                return (
                                  <View
                                    key={st.id}
                                    style={[styles.matrixRow, isSelected && styles.matrixRowSelected]}>
                                    <Tap
                                      role="checkbox"
                                      label={`Select ${st.name}`}
                                      checked={isChecked}
                                      onPress={() =>
                                        setCheckedIds((prev) => ({ ...prev, [st.id]: !prev[st.id] }))
                                      }
                                      style={styles.colCheck}>
                                      <View style={[styles.checkbox, isChecked && styles.checkboxOn]}>
                                        {isChecked ? <Icon name="check" size={11} color={Maple.surface} /> : null}
                                      </View>
                                    </Tap>

                                    <Tap
                                      label={`Inspect ${st.name}`}
                                      selected={isSelected}
                                      onPress={() => inspect(st.id)}
                                      style={[styles.colStudent, styles.studentCell]}>
                                      {st.avatar ? (
                                        <Image decorative source={st.avatar} style={styles.avatar} contentFit="cover" />
                                      ) : (
                                        <View style={styles.avatarFallback}>
                                          <Text aria-hidden style={[TypeScale.meta, { color: Maple.blue }]}>
                                            {initialsOf(st.name)}
                                          </Text>
                                        </View>
                                      )}
                                      <Text
                                        style={[
                                          TypeScale.label,
                                          styles.studentNameText,
                                          { color: isSelected ? Maple.blue : Maple.navy },
                                        ]}
                                        numberOfLines={1}>
                                        {st.name}
                                      </Text>
                                    </Tap>

                                    {vm.competencies.map((comp, cIdx) => {
                                      const sc = st.scores[cIdx] ?? null;
                                      const soFar = st.soFar[cIdx] ?? false;
                                      const tier = soFar ? 'none' : scoreTier(sc);
                                      const colors = TIER_STYLES[tier];
                                      return (
                                        <View key={comp.id} style={styles.colComp}>
                                          <Tap
                                            label={recorded ? `${st.name}, ${comp.label}: ${sc === null ? 'nothing marked yet' : soFar ? `${sc}% so far, too little marked to judge` : `${sc}%`}` : `Edit ${st.name} ${comp.label} score`}
                                            onPress={() => {
                                              if (recorded) {
                                                inspect(st.id);
                                                return;
                                              }
                                              setSelectedId(st.id);
                                              setScoreError(null);
                                              setScoreEdit({
                                                student: st,
                                                comp,
                                                value: sc === null ? '' : String(sc),
                                              });
                                            }}
                                            style={[styles.heatCell, { backgroundColor: colors.bg }]}>
                                            <Text style={[TypeScale.meta, { color: colors.fg }]}>
                                              {sc === null ? '—' : String(sc)}
                                            </Text>
                                          </Tap>
                                        </View>
                                      );
                                    })}

                                    <Tap
                                      label={`View ${st.name} summary`}
                                      onPress={() => inspect(st.id)}
                                      style={[styles.colOverall, styles.overallCell]}>
                                      <Text style={[TypeScale.label, { color: tone.fg }]}>
                                        {st.overall === null ? '—' : `${st.overall}%`}
                                      </Text>
                                      <View style={styles.overallTrack}>
                                        <View
                                          style={[
                                            styles.overallFill,
                                            { width: `${st.overall ?? 0}%`, backgroundColor: tone.bar },
                                          ]}
                                        />
                                      </View>
                                    </Tap>
                                  </View>
                                );
                              })
                            )}

                            {vm.competencies.length > 0 ? (
                              <View style={styles.avgRow}>
                                <View style={styles.colCheck} />
                                <View style={styles.colStudent}>
                                  <Type role="label">Class Average</Type>
                                </View>
                                {vm.competencies.map((comp) => {
                                  const bg =
                                    comp.avgTone === 'red'
                                      ? Maple.errorSoft
                                      : comp.avgTone === 'yellow'
                                        ? Palette.yellow200b
                                        : comp.avgTone === 'green'
                                          ? Maple.successSoft
                                          : Maple.canvas;
                                  const fg = comp.avgTone === 'red' ? Maple.error : Maple.navy;
                                  return (
                                    <View key={comp.id} style={styles.colComp}>
                                      <View style={[styles.heatCell, { backgroundColor: bg }]}>
                                        <Text style={[TypeScale.meta, { color: fg }]}>
                                          {comp.avg === null ? '—' : `${comp.avg}%`}
                                        </Text>
                                      </View>
                                    </View>
                                  );
                                })}
                                <View style={[styles.colOverall, styles.overallCell]}>
                                  <Text style={[TypeScale.label, { color: overallColor(vm.overallAvg).fg }]}>
                                    {vm.overallAvg === null ? '—' : `${vm.overallAvg}%`}
                                  </Text>
                                  <View style={styles.overallTrack}>
                                    <View
                                      style={[
                                        styles.overallFill,
                                        {
                                          width: `${vm.overallAvg ?? 0}%`,
                                          backgroundColor: overallColor(vm.overallAvg).bar,
                                        },
                                      ]}
                                    />
                                  </View>
                                </View>
                              </View>
                            ) : null}
                          </View>
                        </ScrollView>

                        <View style={styles.legendRow}>
                          {[
                            { color: Maple.success, label: '80% and above: ready for harder work' },
                            { color: Palette.green300, label: '70–79%: carry on' },
                            { color: Maple.warning, label: '50–69%: more practice' },
                            { color: Maple.error, label: 'Below 50%: teach it again' },
                            { color: Maple.muted, label: recorded ? 'Grey: too little marked yet' : 'Tap any cell to edit score' },
                          ].map((item) => (
                            <View key={item.label} style={styles.legendItem}>
                              <View style={[styles.legendDot, { backgroundColor: item.color }]} />
                              <Type role="meta" style={styles.checkWords}>{item.label}</Type>
                            </View>
                          ))}
                        </View>
                      </View>
                    ) : null}

                    {/* TAB 2: COMPETENCY ANALYSIS */}
                    {mainTab === 'competencies' ? (
                      <View style={styles.tabBody}>
                        <Type role="meta">
                          Competencies ranked from lowest class average to highest so you can target re-teaching first.
                        </Type>
                        {[...vm.competencies]
                          .sort((a, b) => (a.avg ?? -1) - (b.avg ?? -1))
                          .map((comp) => {
                            const origIdx = vm.competencies.findIndex((c) => c.id === comp.id);
                            const atRiskCount = vm.students.filter((st) => {
                              const s = st.scores[origIdx];
                              return s !== null && s !== undefined && !st.soFar[origIdx] && s < CARRY_ON_FROM;
                            }).length;
                            const barColor =
                              comp.avgTone === 'red'
                                ? Maple.error
                                : comp.avgTone === 'yellow'
                                  ? Maple.warning
                                  : Maple.successText;
                            return (
                              <View key={comp.id} style={styles.compCard}>
                                <View style={styles.compCardTop}>
                                  <View style={styles.compCardLeft}>
                                    <Type role="label">{comp.label}</Type>
                                    <Type role="meta">
                                      {topicStanding(vm, comp, atRiskCount)}
                                    </Type>
                                  </View>
                                  <View style={styles.compCardRight}>
                                    <Text style={[TypeScale.label, { color: barColor }]}>
                                      {comp.avg === null ? '—' : `${comp.avg}%`}
                                    </Text>
                                    <Button
                                      label="Create Group"
                                      compact
                                      variant="secondary"
                                      onPress={() => openGroupSheet(comp)}
                                    />
                                  </View>
                                </View>
                                <View style={styles.barTrack}>
                                  <View
                                    style={[
                                      styles.barFill,
                                      { width: `${comp.avg ?? 0}%`, backgroundColor: barColor },
                                    ]}
                                  />
                                </View>
                              </View>
                            );
                          })}
                      </View>
                    ) : null}

                    {/* TAB 3: INTERVENTION CENTRE */}
                    {mainTab === 'interventions' ? (
                      <View style={styles.tabBody}>
                        <TeacherSupportCasePanel learnerId={selectedStudent?.id} />
                        {vm.groups.length > 0 ? (
                          <View style={styles.sectionBlock}>
                            <Type role="label">Active Small Groups ({vm.groups.length})</Type>
                            {vm.groups.map((grp) => (
                              <Tap
                                key={grp.name}
                                role="link"
                                label={`Open ${grp.name}`}
                                disabled={grp.squad === 0}
                                onPress={() => router.push({ pathname: '/teach/squads', params: { squad: String(grp.squad) } })}
                                style={styles.groupCard}>
                                <View style={styles.groupHeader}>
                                  <Type role="label">{grp.name}</Type>
                                  {grp.competencyLabel ? <Badge label={grp.competencyLabel} tone="info" /> : null}
                                </View>
                                <Type role="meta">
                                  Members ({grp.studentNames.length}): {grp.studentNames.join(', ')}
                                </Type>
                              </Tap>
                            ))}
                          </View>
                        ) : null}

                        <View style={styles.sectionBlock}>
                          <Type role="label">Recent Cohort Interventions</Type>
                          {vm.interventions.length === 0 ? (
                            <Type role="meta">
                              No interventions logged yet. Select a student to send a 1-click pack or create a group.
                            </Type>
                          ) : (
                            vm.interventions.map((iv) => (
                              <View key={iv.id} style={styles.logRow}>
                                <View style={styles.logTop}>
                                  <Type role="label">{iv.studentName}</Type>
                                  <View style={styles.logMeta}>
                                    <Badge label={interventionKindLabel(iv.kind)} tone="info" />
                                    <Type role="meta">{formatShortDate(iv.createdAt)}</Type>
                                  </View>
                                </View>
                                <Type role="bodySecondary">{iv.summary}</Type>
                              </View>
                            ))
                          )}
                        </View>
                      </View>
                    ) : null}

                    {/* TAB 4: PARENT COMMUNICATION */}
                    {mainTab === 'parents' ? (
                      <View style={styles.tabBody}>
                        <View style={styles.parentTopBar}>
                          <Type role="meta" style={styles.flexOne}>
                            Keep families informed with clear progress updates tied to specific competencies.
                          </Type>
                          <Button
                            label="Send Parent Update"
                            icon="send"
                            compact
                            onPress={openParentSheet}
                            disabled={targetStudents.length === 0}
                          />
                        </View>
                        {parentUpdates.length === 0 ? (
                          <Type role="meta">No parent updates sent for this cohort yet.</Type>
                        ) : (
                          parentUpdates.map((iv) => (
                            <View key={iv.id} style={styles.logRow}>
                              <View style={styles.logTop}>
                                <Type role="label">{iv.studentName}&apos;s Guardian</Type>
                                <Type role="meta">{formatShortDate(iv.createdAt)}</Type>
                              </View>
                              <Type role="bodySecondary">{iv.summary}</Type>
                            </View>
                          ))
                        )}
                      </View>
                    ) : null}
                  </Panel>

                  {/* Insights & Recommendations Row */}
                  <Panel style={styles.insightsPanel}>
                    <View style={styles.insightsHead}>
                      <Icon name="sparkle" size={16} color={Maple.blue} />
                      <Type role="cardTitle">Class Insights & Next Actions</Type>
                    </View>

                    <View style={[styles.insightsGrid, wide && styles.insightsGridWide]}>
                      <View style={[styles.insightCard, styles.insightRed]}>
                        <View style={styles.insightTop}>
                          <Text style={[TypeScale.label, { color: Maple.error }]}>
                            {vm.kpis.atRisk} student{vm.kpis.atRisk === 1 ? '' : 's'} at risk
                          </Text>
                          <Type role="meta">
                            Scoring below 64% overall or under 55% in a core competency. Prioritize immediate support.
                          </Type>
                        </View>
                        <Button
                          label="Filter At-Risk"
                          compact
                          variant="secondary"
                          onPress={() => {
                            setMainTab('heatmap');
                            setStatusFilter('at_risk');
                            const firstRisk = vm.students.find((s) => s.status === 'at_risk');
                            if (firstRisk) setSelectedId(firstRisk.id);
                          }}
                        />
                      </View>

                      <View style={[styles.insightCard, styles.insightAmber]}>
                        <View style={styles.insightTop}>
                          <Text style={[TypeScale.label, { color: Maple.warningText }]}>Common class gaps</Text>
                          <Type role="meta">
                            {commonGapsWords(vm, weakestTwo)}
                          </Type>
                        </View>
                        <Button
                          label="Start Support Group"
                          compact
                          variant="secondary"
                          onPress={() => openGroupSheet(weakestTwo[0] ?? commonGaps(vm)[0]?.topic)}
                          disabled={vm.students.length === 0}
                        />
                      </View>

                      <View style={[styles.insightCard, styles.insightGreen]}>
                        <View style={styles.insightTop}>
                          <Text style={[TypeScale.label, { color: Maple.successText }]}>Celebrate progress</Text>
                          <Type role="meta">
                            {vm.kpis.onTrack} student{vm.kpis.onTrack === 1 ? '' : 's'} on track or mastering every competency.
                          </Type>
                        </View>
                        <Button
                          label="View High Performers"
                          compact
                          variant="secondary"
                          onPress={() => {
                            setMainTab('heatmap');
                            setStatusFilter('on_track');
                            const top = vm.students.find((s) => s.status === 'on_track');
                            if (top) inspect(top.id);
                          }}
                        />
                      </View>
                    </View>
                  </Panel>
                </View>

                {/* Right Column: Student Detail & 1-Click Intervention Centre */}
                <Panel style={[styles.drawerPanel, wide && styles.drawerPanelWide]}>
                  <ScrollHost.Provider value={scroll}>
                    <PanelTop presses={presses} follow={!wide} />
                  </ScrollHost.Provider>
                  {!selectedStudent ? (
                    <EmptyState
                      icon="person"
                      title="Select a student"
                      body="Pick any learner from the heatmap to inspect their competencies and log interventions."
                    />
                  ) : (
                    <View style={styles.drawerInner}>
                      <View style={styles.drawerHeader}>
                        {selectedStudent.avatar ? (
                          <Image decorative source={selectedStudent.avatar} style={styles.drawerAvatar} contentFit="cover" />
                        ) : (
                          <View style={[styles.avatarFallback, styles.drawerAvatarFallback]}>
                            <Text aria-hidden style={[TypeScale.label, { color: Maple.blue }]}>
                              {initialsOf(selectedStudent.name)}
                            </Text>
                          </View>
                        )}
                        <View style={styles.flexOne}>
                          <Type role="cardTitle" lines={1}>
                            {selectedStudent.name}
                          </Type>
                          <View style={styles.drawerMetaRow}>
                            <Type role="meta">
                              {vm.activeCohort.term} ·{' '}
                              {selectedStudent.overall === null ? 'No overall score yet' : `${selectedStudent.overall}% Overall`}
                            </Type>
                            <Badge
                              label={statusLabel(selectedStudent.status)}
                              tone={statusBadgeTone(selectedStudent.status)}
                            />
                          </View>
                        </View>
                        {onSkillTree ? (
                          <Button
                            label="Skill Tree"
                            icon="share"
                            variant="secondary"
                            size="compact"
                            onPress={() => onSkillTree({ id: selectedStudent.id, name: selectedStudent.name })}
                          />
                        ) : null}
                      </View>

                      <View style={styles.drawerTabs}>
                        {(
                          [
                            { id: 'overview', label: 'Overview' },
                            { id: 'gaps', label: 'Gaps' },
                            { id: 'interventions', label: 'Actions' },
                            { id: 'history', label: `History (${studentInterventions.length})` },
                          ] as const
                        ).map((t) => {
                          const on = drawerTab === t.id;
                          return (
                            <Tap
                              key={t.id}
                              role="tab"
                              label={t.label}
                              selected={on}
                              onPress={() => setDrawerTab(t.id)}
                              style={[styles.drawerTab, on && styles.drawerTabOn]}>
                              <Text style={[TypeScale.meta, { color: on ? Maple.blue : Maple.muted }]}>{t.label}</Text>
                            </Tap>
                          );
                        })}
                      </View>

                      {drawerTab === 'overview' || drawerTab === 'gaps' ? (
                        <View style={styles.sectionBlock}>
                          <Type role="label">
                            {drawerTab !== 'gaps' ? 'Competency Breakdown' : recorded ? 'Learning gaps' : 'Priority Learning Gaps (< 75%)'}
                          </Type>
                          {recorded && drawerTab === 'gaps' ? <LearnerGaps gaps={selectedStudent.gaps} name={selectedStudent.name} /> : null}
                          {(recorded && drawerTab === 'gaps' ? [] : vm.competencies)
                            .map((comp, idx) => ({ comp, sc: selectedStudent.scores[idx] ?? null, soFar: selectedStudent.soFar[idx] ?? false }))
                            .filter(({ sc }) => (drawerTab === 'gaps' ? sc === null || sc < 75 : true))
                            .map(({ comp, sc, soFar }) => {
                              const barColor =
                                sc === null || soFar
                                  ? Maple.border
                                  : sc >= 80
                                    ? Maple.successText
                                    : sc >= 65
                                      ? Maple.warning
                                      : Maple.error;
                              return (
                                <Tap
                                  key={comp.id}
                                  label={recorded ? `${comp.label}: see learning gaps` : `Edit ${comp.label} score`}
                                  onPress={() => {
                                    if (recorded) {
                                      setDrawerTab('gaps');
                                      return;
                                    }
                                    setScoreError(null);
                                    setScoreEdit({
                                      student: selectedStudent,
                                      comp,
                                      value: sc === null ? '' : String(sc),
                                    });
                                  }}
                                  style={styles.breakdownRow}>
                                  <Type role="meta" lines={1} style={styles.breakdownLabel}>
                                    {comp.label}
                                  </Type>
                                  <Text style={[TypeScale.meta, styles.breakdownPct, { color: Maple.navy }]}>
                                    {sc === null ? '—' : `${sc}%`}
                                  </Text>
                                  <View style={styles.breakdownTrack}>
                                    <View
                                      style={[
                                        styles.breakdownFill,
                                        { width: `${sc ?? 0}%`, backgroundColor: barColor },
                                      ]}
                                    />
                                  </View>
                                </Tap>
                              );
                            })}
                        </View>
                      ) : null}

                      {drawerTab === 'overview' || drawerTab === 'interventions' ? (
                        <View style={styles.sectionBlock}>
                          <Type role="label">1-Click Intervention Actions</Type>

                          <View style={styles.actionCardPrimary}>
                            <View style={styles.actionHead}>
                              <View style={[styles.actionIcon, { backgroundColor: Maple.blueSelected }]}>
                                <Icon name="book" size={14} color={Maple.blue} />
                              </View>
                              <View style={styles.flexOne}>
                                <View style={styles.actionTitleRow}>
                                  <Type role="label">Send Intervention Pack</Type>
                                  <Badge label="1-Click" tone="info" />
                                </View>
                                <Type role="meta">
                                  Assembles targeted support for {targetLabel}
                                  {packAbout ? ` (${packAbout})` : ''}
                                  .
                                </Type>
                              </View>
                            </View>

                            <View style={styles.checkList}>
                              {(
                                [
                                  { key: 'video', label: lines?.video ?? 'Remedial video (10–15 min)' },
                                  { key: 'questions', label: lines?.questions ?? (recorded ? 'Targeted practice questions' : '5 targeted practice questions') },
                                  { key: 'autoAssign', label: `Auto-assign to ${targetLabel}` },
                                ] as const
                              ).map((item) => {
                                const on = packOpts[item.key];
                                return (
                                  <Tap
                                    key={item.key}
                                    role="checkbox"
                                    label={item.label}
                                    checked={on}
                                    onPress={() => setPackOpts((p) => ({ ...p, [item.key]: !p[item.key] }))}
                                    style={styles.checkRow}>
                                    <View style={[styles.checkbox, on && styles.checkboxOn]}>
                                      {on ? <Icon name="check" size={11} color={Maple.surface} /> : null}
                                    </View>
                                    <Type role="meta" style={styles.checkWords}>{item.label}</Type>
                                  </Tap>
                                );
                              })}
                            </View>

                            <Button
                              label={`Send Pack to ${checkedList.length > 1 ? `${checkedList.length} Students` : selectedStudent.name.split(' ')[0]}`}
                              icon="send"
                              compact
                              busy={busy}
                              disabled={nothingToSend}
                              onPress={() => void handleSendPack()}
                            />
                          </View>

                          <View style={styles.actionCard}>
                            <View style={styles.actionHead}>
                              <View style={[styles.actionIcon, { backgroundColor: Maple.successSoft }]}>
                                <Icon name="chat" size={14} color={Maple.successText} />
                              </View>
                              <View style={styles.flexOne}>
                                <Type role="label">Send Parent Update</Type>
                                <Type role="meta">
                                  Share a quick competency progress note with {selectedStudent.name.split(' ')[0]}&apos;s guardian.
                                </Type>
                              </View>
                            </View>
                            <Button
                              label="Compose Parent Update"
                              variant="secondary"
                              compact
                              onPress={openParentSheet}
                            />
                          </View>

                          <View style={styles.actionCard}>
                            <View style={styles.actionHead}>
                              <View style={[styles.actionIcon, { backgroundColor: Maple.blueSelected }]}>
                                <Icon name="people" size={14} color={Maple.blue} />
                              </View>
                              <View style={styles.flexOne}>
                                <Type role="label">Small Intervention Group</Type>
                                <Type role="meta">
                                  Group {targetLabel} with peers sharing similar learning gaps.
                                </Type>
                              </View>
                            </View>
                            <Button
                              label="Add to Intervention Group"
                              variant="secondary"
                              compact
                              onPress={() => openGroupSheet()}
                            />
                          </View>
                        </View>
                      ) : null}

                      {drawerTab === 'history' ? (
                        <View style={styles.sectionBlock}>
                          <Type role="label">Intervention History</Type>
                          {studentInterventions.length === 0 ? (
                            <Type role="meta">No interventions recorded for {selectedStudent.name} yet.</Type>
                          ) : (
                            studentInterventions.map((iv) => (
                              <View key={iv.id} style={styles.logRow}>
                                <View style={styles.logTop}>
                                  <Badge label={interventionKindLabel(iv.kind)} tone="info" />
                                  <Type role="meta">{formatShortDate(iv.createdAt)}</Type>
                                </View>
                                <Type role="bodySecondary">{iv.summary}</Type>
                              </View>
                            ))
                          )}
                        </View>
                      ) : null}
                    </View>
                  )}
                </Panel>
              </View>
            </>
          )}

          {reviews?.foot}
        </>
      )}

      {/* Sheet 1: New Cohort */}
      <Sheet visible={cohortSheetOpen} onClose={() => setCohortSheetOpen(false)} title="New Class Cohort">
        <View style={styles.sheetBody}>
          <Type role="meta">
            {cohortClass ? "Names and colours one of your classes. Its learners, topics and percentages come from the class's own work." : 'Creates a mastery matrix with core competencies ready to score.'}
          </Type>
          {cohortClass ? (
            <SelectBox
              label="Class"
              showLabel
              value={String(cohortClass.id)}
              options={vm.classes.map((c) => ({ key: String(c.id), label: `${c.title} · ${c.grade_level} · ${c.school}` }))}
              onChange={(key) => setClassId(Number(key))}
            />
          ) : null}
          <Field
            label="Class name"
            value={cohortTitle}
            onChangeText={setCohortTitle}
            placeholder="e.g. S4 Physics Revision"
          />
          <Field label="Term" value={cohortTerm} onChangeText={setTypedTerm} placeholder="Term 3" />
          <View style={styles.colorRow}>
            {(['blue', 'green', 'amber', 'red'] as const).map((c) => {
              const on = cohortColor === c;
              return (
                <Tap
                  key={c}
                  label={`Color ${c}`}
                  selected={on}
                  onPress={() => setCohortColor(c)}
                  style={[styles.colorChip, on && styles.colorChipOn]}>
                  <View style={[styles.cohortDot, { backgroundColor: COHORT_DOTS[c] }]} />
                  <Text style={[TypeScale.meta, { color: on ? Maple.blue : Maple.body }]}>{c}</Text>
                </Tap>
              );
            })}
          </View>
          <ErrorText message={cohortError} />
          <Button label="Create Cohort" icon="check" busy={busy} onPress={() => void submitNewCohort()} />
        </View>
      </Sheet>

      {/* Sheet 2: Parent Update */}
      <Sheet visible={parentSheetOpen} onClose={() => setParentSheetOpen(false)} title="Send Parent Progress Update">
        <View style={styles.sheetBody}>
          <Type role="meta">For {targetLabel}</Type>
          <Field
            label="Message to parent / guardian"
            value={parentMessage}
            onChangeText={setParentMessage}
            multiline
            placeholder="Share current progress and next steps..."
          />
          <ErrorText message={parentError} />
          <Button label="Send Update" icon="send" busy={busy} onPress={() => void submitParentUpdate()} />
        </View>
      </Sheet>

      {/* Sheet 3: Small Intervention Group */}
      <Sheet visible={groupSheetOpen} onClose={() => setGroupSheetOpen(false)} title="Add to Intervention Group">
        <View style={styles.sheetBody}>
          <Type role="meta">Assigning {namesOf(groupStudents)}</Type>
          <Field
            label="Group name"
            value={groupName}
            onChangeText={setGroupName}
            placeholder="e.g. Trigonometry Rescue Group"
          />
          {recorded ? (
            <SelectBox
              label="Target competency"
              showLabel
              value={String(groupTopic ?? '')}
              options={vm.competencies.map((c) => ({ key: String(c.id), label: c.label }))}
              onChange={(key) => pickGroupTopic(vm.competencies.find((c) => String(c.id) === key))}
            />
          ) : (
            <Field
              label="Target competency"
              value={groupComp}
              onChangeText={setGroupComp}
              placeholder="e.g. Trigonometry"
            />
          )}
          <ErrorText message={groupError} />
          <Button label="Save Group Assignment" icon="check" busy={busy} onPress={() => void submitSmallGroup()} />
        </View>
      </Sheet>

      {/* Sheet 4: Edit Mastery Score */}
      <Sheet
        visible={Boolean(scoreEdit)}
        onClose={() => setScoreEdit(null)}
        title={scoreEdit ? `${scoreEdit.student.name} · ${scoreEdit.comp.label}` : 'Edit Score'}>
        <View style={styles.sheetBody}>
          <Type role="meta">Update competency score (0–100) or clear to mark Not Enough Data.</Type>
          <Field
            label="Score (%)"
            value={scoreEdit?.value ?? ''}
            onChangeText={(v) => setScoreEdit((prev) => (prev ? { ...prev, value: v } : null))}
            keyboardType="numeric"
            placeholder="e.g. 78"
          />
          <ErrorText message={scoreError} />
          <View style={styles.sheetActions}>
            <Button label="Save Score" icon="check" busy={busy} onPress={() => void submitScoreEdit(false)} />
            <Button
              label="Clear Score"
              variant="secondary"
              busy={busy}
              onPress={() => void submitScoreEdit(true)}
            />
          </View>
        </View>
      </Sheet>
    </PageScroll>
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
  retryRow: { marginTop: Space.sm, alignSelf: 'flex-start' },

  headerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.sm,
  },
  headerLeft: { flex: 1, minWidth: 220, gap: Space.xxs },
  pageTitle: { color: Maple.navy, fontWeight: '800' },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },

  cohortRow: { gap: Space.xs, paddingVertical: Space.xxs },
  cohortPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    paddingHorizontal: Space.sm,
    paddingVertical: Space.xs,
    borderRadius: Radii.card,
    backgroundColor: Maple.surface,
    borderWidth: 1,
    borderColor: Maple.border,
  },
  cohortPillOn: {
    backgroundColor: Maple.blueSelected,
    borderColor: Maple.blueLine,
  },
  cohortDot: { width: 8, height: 8, borderRadius: Radii.pill },

  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Space.sm,
  },
  kpiGridWide: {
    flexWrap: 'nowrap',
  },
  kpiCard: {
    flex: 1,
    minWidth: 165,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    padding: Space.sm,
    backgroundColor: Maple.surface,
    borderRadius: Radii.card,
    borderWidth: 1,
    borderColor: Maple.border,
  },
  kpiCardWide: {
    minWidth: 0,
  },
  kpiCardOn: {
    borderColor: Maple.blue,
    backgroundColor: Maple.blueSelected,
  },
  kpiIconBox: {
    width: 34,
    height: 34,
    borderRadius: Radii.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kpiText: { flex: 1, minWidth: 0, gap: 2 },

  workspace: { gap: Space.md },
  workspaceWide: { flexDirection: 'row', alignItems: 'stretch' },
  mainCol: { flex: 1, minWidth: 0, gap: Space.md },
  mainPanel: { flex: 1, padding: Space.md, gap: Space.md },

  toolbarRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.sm,
    borderBottomWidth: 1,
    borderBottomColor: Maple.border,
    paddingBottom: Space.sm,
  },
  // Beside the search box a phone's row had room for one tab, with no sign of the other three.
  toolbarPhone: { flexDirection: 'column', flexWrap: 'nowrap', alignItems: 'stretch' },
  tabList: { gap: Space.xs },
  tabBtn: {
    paddingHorizontal: Space.sm,
    paddingVertical: Space.xs,
    borderRadius: Radii.control,
  },
  tabBtnOn: { backgroundColor: Maple.blueSelected },

  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    minWidth: 180,
    maxWidth: 240,
    height: 34,
    paddingHorizontal: Space.sm,
    borderRadius: Radii.control,
    backgroundColor: Maple.canvas,
    borderWidth: 1,
    borderColor: Maple.border,
  },
  searchPhone: { maxWidth: '100%' },
  searchInput: {
    flex: 1,
    color: Maple.navy,
    fontSize: TypeScale.meta.fontSize,
    alignSelf: 'stretch',
    paddingVertical: 0,
  },

  bulkBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.sm,
    padding: Space.sm,
    borderRadius: Radii.control,
    backgroundColor: Maple.blueSelected,
    borderWidth: 1,
    borderColor: Maple.blueLine,
  },
  bulkActions: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  clearLink: { paddingHorizontal: Space.xs, paddingVertical: Space.xxs },

  tabBody: { gap: Space.sm },
  filterNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Space.xs,
  },

  matrixScrollContent: { flexGrow: 1 },
  matrixTable: { flexGrow: 1, flexShrink: 0, gap: 2 },
  matrixHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Space.xs,
    borderBottomWidth: 1,
    borderBottomColor: Maple.border,
  },
  matrixRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Space.xs,
    borderBottomWidth: 1,
    borderBottomColor: Maple.canvas,
    borderRadius: Radii.control,
  },
  matrixRowSelected: { backgroundColor: Maple.blueSelected },
  avgRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Space.sm,
    borderTopWidth: 1,
    borderTopColor: Maple.border,
    marginTop: Space.xxs,
  },
  emptyTable: { paddingVertical: Space.lg, alignItems: 'center' },

  colCheck: { width: 32, alignItems: 'center', justifyContent: 'center' },
  colStudent: { flex: 2, minWidth: 148, paddingRight: Space.xs },
  colComp: { flex: 1, minWidth: 64, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2 },
  colOverall: { flex: 1.15, minWidth: 88, paddingLeft: Space.xs },

  compHeaderText: { textAlign: 'center' },
  checkbox: {
    width: 16,
    height: 16,
    borderRadius: Radii.control,
    borderWidth: 1.5,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxOn: { backgroundColor: Maple.blue, borderColor: Maple.blue },

  studentCell: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  studentNameText: { flex: 1 },
  avatar: { width: 26, height: 26, borderRadius: Radii.pill },
  avatarFallback: {
    width: 26,
    height: 26,
    borderRadius: Radii.pill,
    backgroundColor: Maple.blueSelected,
    alignItems: 'center',
    justifyContent: 'center',
  },

  heatCell: {
    width: '100%',
    maxWidth: 64,
    height: 28,
    borderRadius: Radii.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
  overallCell: { gap: 3 },
  overallTrack: {
    height: 5,
    borderRadius: Radii.pill,
    backgroundColor: Maple.canvas,
    overflow: 'hidden',
  },
  overallFill: { height: '100%', borderRadius: Radii.pill },

  legendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Space.md,
    paddingTop: Space.xs,
    borderTopWidth: 1,
    borderTopColor: Maple.border,
  },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs },
  legendDot: { width: 10, height: 10, borderRadius: Radii.control },

  compCard: {
    padding: Space.sm,
    borderRadius: Radii.control,
    backgroundColor: Maple.canvas,
    gap: Space.xs,
  },
  compCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.sm,
  },
  compCardLeft: { flex: 1, gap: 2 },
  compCardRight: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  barTrack: {
    height: 6,
    borderRadius: Radii.pill,
    backgroundColor: Maple.surface,
    overflow: 'hidden',
  },
  barFill: { height: '100%', borderRadius: Radii.pill },

  sectionBlock: { gap: Space.xs },
  groupCard: {
    padding: Space.sm,
    borderRadius: Radii.control,
    backgroundColor: Maple.blueSelected,
    borderWidth: 1,
    borderColor: Maple.blueLine,
    gap: Space.xxs,
  },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.xs,
  },
  logRow: {
    padding: Space.sm,
    borderRadius: Radii.control,
    backgroundColor: Maple.canvas,
    gap: Space.xxs,
  },
  logTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.xs,
  },
  logMeta: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  parentTopBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.sm,
  },

  insightsPanel: { padding: Space.md, gap: Space.sm },
  insightsHead: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  insightsGrid: { gap: Space.sm },
  insightsGridWide: { flexDirection: 'row', alignItems: 'stretch' },
  insightCard: {
    flex: 1,
    minWidth: 0,
    padding: Space.sm,
    borderRadius: Radii.control,
    borderWidth: 1,
    gap: Space.sm,
    justifyContent: 'space-between',
  },
  insightTop: { gap: Space.xxs },
  insightRed: { backgroundColor: Maple.errorSoft, borderColor: Palette.red300e },
  insightAmber: { backgroundColor: Maple.warningSoft, borderColor: Palette.amber400c },
  insightGreen: { backgroundColor: Maple.successSoft, borderColor: Palette.green300c },

  drawerPanel: { padding: Space.md },
  drawerPanelWide: { width: 340 },
  drawerInner: { gap: Space.md },
  drawerHeader: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  drawerAvatar: { width: 42, height: 42, borderRadius: Radii.pill },
  drawerAvatarFallback: { width: 42, height: 42 },
  drawerMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Space.xs,
    marginTop: 2,
  },

  drawerTabs: {
    flexDirection: 'row',
    gap: Space.xxs,
    borderBottomWidth: 1,
    borderBottomColor: Maple.border,
    paddingBottom: Space.xs,
  },
  drawerTab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Space.xxs,
    paddingVertical: Space.xxs,
    borderRadius: Radii.control,
  },
  drawerTabOn: { backgroundColor: Maple.blueSelected },

  breakdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    paddingVertical: 3,
  },
  breakdownLabel: { flex: 1 },
  breakdownPct: { width: 40, textAlign: 'right' },
  breakdownTrack: {
    width: 72,
    height: 6,
    borderRadius: Radii.pill,
    backgroundColor: Maple.canvas,
    overflow: 'hidden',
  },
  breakdownFill: { height: '100%', borderRadius: Radii.pill },

  actionCardPrimary: {
    padding: Space.sm,
    borderRadius: Radii.control,
    backgroundColor: Maple.blueSelected,
    borderWidth: 1,
    borderColor: Maple.blueLine,
    gap: Space.sm,
  },
  actionCard: {
    padding: Space.sm,
    borderRadius: Radii.control,
    backgroundColor: Maple.canvas,
    borderWidth: 1,
    borderColor: Maple.border,
    gap: Space.sm,
  },
  actionHead: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.xs },
  actionIcon: {
    width: 28,
    height: 28,
    borderRadius: Radii.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  checkList: { gap: Space.xs },
  checkWords: { flexShrink: 1 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },

  sheetBody: { gap: Space.sm },
  sheetActions: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  colorRow: { flexDirection: 'row', gap: Space.xs },
  colorChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xxs,
    paddingHorizontal: Space.sm,
    paddingVertical: Space.xs,
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
  },
  colorChipOn: { borderColor: Maple.blue, backgroundColor: Maple.blueSelected },
});
