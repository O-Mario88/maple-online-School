/**
 * Teacher Marking & Rapid Speed-Grader (/teach/grading and /teach/grading/[assignmentId]).
 * Standardized to match the learner side's smaller typography (<Type> / TypeScale),
 * Space, Radii, Tap, Button, Panel, Sheet, and unified white top-bar / sidebar chrome.
 *
 * Preserves the parallel Activities of Integration (?tab=activities) and Project Work (?tab=projects)
 * marking tabs on live API builds alongside the full 3-column Assignment Speed-Grader.
 */
import { type Href, router, useLocalSearchParams } from 'expo-router';
import { type ComponentRef, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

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
} from '@/components/ui';
import { useOpenTabInView } from '@/components/ui/open-tab-in-view';
import { Sheet } from '@/components/ui/Sheet';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { Panel } from '@/features/learner/home/DashboardKit';
import { ActivityMarking } from '@/features/teacher/activities/ActivityMarking';
import { useWaitingActivityWork } from '@/features/teacher/activities/activities-api';
import { ProjectMarking } from '@/features/teacher/activities/ProjectMarking';
import { useWaitingTeams } from '@/features/teacher/activities/projects-api';
import { openResults, workKey } from '@/features/teacher/results/results-place';
import { CARRY_ON_FROM } from '@/lib/bands';
import { PAGE_GUTTER, PAGE_MAX_WIDTH } from '@/lib/layout';
import { toast } from '@/lib/toast';
import type { SpeedGrader } from '@/mock/teacher-speed-grader';

import { AttemptsCard } from './AttemptsCard';
import { CountsTowards } from './CountsTowards';
import { HandInWork } from './HandInWork';
import { useAskForSuggestion, useKeepMark, useDecideReview, useReturnWork, useSaveTeacherGrade, useTeacherGradingApi } from './grading-api';
import {
  criterionMaxes,
  earlierAnswers,
  filterQueue,
  firstName,
  formatDueLabel,
  formatSubmittedTime,
  fromApi,
  fromMock,
  gradeBand,
  initialsOf,
  openingMark,
  QUICK_COMMENTS,
  lateNow,
  leftToMark,
  levelsToSave,
  outcomeLevels,
  rubricFor,
  sentMark,
  standingLabel,
  sumRubric,
  UNFINISHED_BAND,
  UNSCORED_BAND,
  withLearner,
  type GradingSubmission,
  type GradingViewModel,
  type KeptMark,
  type QueueFilter,
} from './grading-data';
import { PaperMarking, PaperStudentView } from './PaperMarking';
import { EarlierAnswers, ReturnBox, type ReturnRequest, WithLearnerNote } from './ReturnWork';
import { PeerReviewsCard } from './PeerReviewsCard';
import { SharedWording } from './SharedWording';
import { StepTap } from './StepTap';
import { type KeepMark, useKeptMarks } from './useKeptMarks';

/** The longest reason the server keeps. */
const REASON_MAX = 500;

interface MarkInHand {
  /** The criteria marked so far; one left out has no mark yet. */
  readonly rubric: Record<string, number>;
  readonly feedback: string;
  readonly quickSelected: Record<string, boolean>;
  readonly reason: string;
}

const chosen = (quick: Readonly<Record<string, boolean>>): string[] => Object.keys(quick).filter((k) => quick[k]);

/** An unfinished mark as it is kept: it has a score only once every criterion is marked. */
const toKeep = ({ rubric, feedback, quickSelected, reason }: MarkInHand, finished: boolean): KeptMark => ({ score: finished ? sumRubric(rubric) : null, feedback, rubricScores: rubric, quickComments: chosen(quickSelected), reason });

type MarkingTab = 'assignments' | 'activities' | 'projects';

function statusTone({ status, kept }: Pick<GradingSubmission, 'status' | 'kept'>): 'good' | 'info' | 'warning' | 'neutral' {
  if (status === 'returned') return 'neutral';
  if (status === 'graded' || kept) return 'good';
  if (status === 'ai_scored') return 'info';
  return 'warning';
}

export function LiveTeacherGradingScreen({
  embedded = false,
  forcedAssignmentId,
  onOpenCreate,
}: {
  embedded?: boolean;
  forcedAssignmentId?: number;
  onOpenCreate?: () => void;
} = {}) {
  const params = useLocalSearchParams<{ tab?: string; assignmentId?: string; id?: string }>();
  const initialAssignmentId = useMemo(() => {
    if (forcedAssignmentId && forcedAssignmentId > 0) return forcedAssignmentId;
    const n = Number(params.assignmentId);
    return Number.isInteger(n) && n > 0 ? n : undefined;
  }, [forcedAssignmentId, params.assignmentId]);
  const initialSubmissionId = useMemo(() => {
    const n = Number(params.id);
    return Number.isInteger(n) && n > 0 ? n : undefined;
  }, [params.id]);

  const [pickedAssignmentId, setPickedAssignmentId] = useState<number | undefined>(undefined);
  const assignmentId = pickedAssignmentId ?? initialAssignmentId;
  const activeTab: MarkingTab = embedded
    ? 'assignments'
    : params.tab === 'activities'
      ? 'activities'
      : params.tab === 'projects'
        ? 'projects'
        : 'assignments';

  const query = useTeacherGradingApi(assignmentId);
  // Opened on the work with most waiting, the page stays on it: otherwise the last mark sent would move it to other work.
  const opened = query.data?.active_assignment?.id;
  if (assignmentId === undefined && opened !== undefined) setPickedAssignmentId(opened);
  const saveGrade = useSaveTeacherGrade();
  const keepMark = useKeepMark();
  const returnWork = useReturnWork();
  const decide = useDecideReview();
  const askForSuggestion = useAskForSuggestion(query.data);
  const activityWork = useWaitingActivityWork();
  const teams = useWaitingTeams();

  const switchTab = (next: MarkingTab) => {
    router.setParams({
      tab: next === 'assignments' ? undefined : next,
      id: undefined,
      work: undefined,
      team: undefined,
    });
  };

  if (!embedded && (activeTab === 'activities' || activeTab === 'projects')) {
    return (
      <PageScroll style={styles.scroll} contentContainerStyle={styles.container}>
        <MarkingTopTabs
          active={activeTab}
          assignmentsWaiting={query.data?.counts.waiting ?? 0}
          activitiesWaiting={activityWork.data?.length ?? 0}
          projectsWaiting={teams.data?.length ?? 0}
          onChange={switchTab}
        />
        {activeTab === 'activities' ? <ActivityMarking /> : <ProjectMarking />}
      </PageScroll>
    );
  }

  if (query.isPending && !query.data) {
    if (embedded) return <Loading label="Loading Speed-Grader submissions" />;
    return (
      <PageScroll style={styles.scroll} contentContainerStyle={styles.container}>
        <MarkingTopTabs
          active="assignments"
          assignmentsWaiting={0}
          activitiesWaiting={activityWork.data?.length ?? 0}
          projectsWaiting={teams.data?.length ?? 0}
          onChange={switchTab}
        />
        <Loading label="Loading Speed-Grader submissions" />
      </PageScroll>
    );
  }

  if (query.isError && !query.data) {
    const errPanel = (
      <Panel>
        <ErrorText message={query.error.message} />
        <View style={styles.retryRow}>
          <Button label="Try again" onPress={() => void query.refetch()} />
        </View>
      </Panel>
    );
    if (embedded) return errPanel;
    return (
      <PageScroll style={styles.scroll} contentContainerStyle={styles.container}>
        <MarkingTopTabs
          active="assignments"
          assignmentsWaiting={0}
          activitiesWaiting={activityWork.data?.length ?? 0}
          projectsWaiting={teams.data?.length ?? 0}
          onChange={switchTab}
        />
        {errPanel}
      </PageScroll>
    );
  }

  const vm = fromApi(query.data);

  return (
    <TeacherSpeedGraderBoard
      vm={vm}
      embedded={embedded}
      initialSubmissionId={initialSubmissionId}
      showModeTabs={!embedded}
      activitiesWaiting={activityWork.data?.length ?? 0}
      projectsWaiting={teams.data?.length ?? 0}
      onSwitchModeTab={switchTab}
      onOpenCreate={onOpenCreate}
      busy={saveGrade.isPending}
      onSelectAssignment={(id) => setPickedAssignmentId(id)}
      onResults={(id) => openResults('marking', workKey(id))}
      onOpenWork={askForSuggestion}
      onSaveGrade={async (submissionId, body) => {
        await saveGrade.mutateAsync({ submissionId, body });
      }}
      onKeepMark={keepMark}
      onDecideReview={(id, decision) => decide.mutate({ id, decision })}
      deciding={decide.isPending}
      onReturnWork={(submissionId, request) => returnWork.mutateAsync({ submissionId, ...request })}
    />
  );
}

export function SampleTeacherGradingScreen({
  g,
  dueAt,
  embedded = false,
  onOpenCreate,
}: {
  g: SpeedGrader;
  /** The board's due date for the set, where the board is drawn beside the grader. */
  dueAt?: string;
  embedded?: boolean;
  onOpenCreate?: () => void;
}) {
  const base = useMemo(() => fromMock(g, dueAt), [g, dueAt]);
  const [submissions, setSubmissions] = useState<GradingSubmission[]>([...base.submissions]);

  const vm = useMemo<GradingViewModel>(() => {
    const graded = submissions.filter((s) => s.status === 'graded').length;
    return {
      ...base,
      counts: { toGrade: submissions.length - graded, graded, total: submissions.length },
      submissions,
    };
  }, [base, submissions]);

  return (
    <TeacherSpeedGraderBoard
      vm={vm}
      embedded={embedded}
      showModeTabs={false}
      activitiesWaiting={0}
      projectsWaiting={0}
      onOpenCreate={onOpenCreate}
      busy={false}
      onSelectAssignment={() => undefined}
      onSaveGrade={async (submissionId, body) => {
        const now = new Date().toISOString();
        setSubmissions((prev) =>
          prev.map((s) =>
            s.id === submissionId
              ? {
                  ...s,
                  status: 'graded',
                  score: body.score,
                  feedback: body.feedback,
                  rubricScores: body.rubric_scores ?? {},
                  quickComments: body.quick_comments ?? [],
                  gradedAt: now,
                }
              : s,
          ),
        );
      }}
      onReturnWork={async (submissionId, { note, handInBy }) => {
        const returnedAt = new Date().toISOString();
        setSubmissions((prev) =>
          prev.map((s) =>
            s.id === submissionId
              ? { ...s, status: 'returned', returns: [...s.returns, { id: s.returns.length + 1, note, handInBy, returnedAt, handedInAt: s.submittedAt, cameBackAt: null, answerText: s.answerText, handIn: s.handIn }] }
              : s,
          ),
        );
      }}
    />
  );
}

function MarkingTopTabs({
  active,
  assignmentsWaiting,
  activitiesWaiting,
  projectsWaiting,
  onChange,
}: {
  active: MarkingTab;
  assignmentsWaiting: number;
  activitiesWaiting: number;
  projectsWaiting: number;
  onChange: (t: MarkingTab) => void;
}) {
  const items: readonly { id: MarkingTab; label: string; count: number; icon: 'clipboard' | 'bulb' | 'target' }[] = [
    { id: 'assignments', label: 'Assignments', count: assignmentsWaiting, icon: 'clipboard' },
    { id: 'activities', label: 'Activities of Integration', count: activitiesWaiting, icon: 'bulb' },
    { id: 'projects', label: 'Project Work', count: projectsWaiting, icon: 'target' },
  ];
  const [strip, placed] = useOpenTabInView(active);
  return (
    <Panel style={styles.modeTabPanel}>
      <ScrollView ref={strip} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.modeTabList}>
        {items.map((item) => {
          const on = active === item.id;
          return (
            <Tap
              key={item.id}
              role="tab"
              label={item.label}
              selected={on}
              onPress={() => onChange(item.id)}
              onLayout={placed(item.id)}
              style={[styles.modeTab, on && styles.modeTabOn]}>
              <Icon name={item.icon} size={14} color={on ? Maple.blue : Maple.muted} />
              <Text style={[TypeScale.label, { color: on ? Maple.blue : Maple.muted }]}>{item.label}</Text>
              {item.count > 0 ? <Badge label={String(item.count)} tone={on ? 'info' : 'neutral'} /> : null}
            </Tap>
          );
        })}
      </ScrollView>
    </Panel>
  );
}

interface BoardProps {
  vm: GradingViewModel;
  embedded?: boolean;
  initialSubmissionId?: number;
  showModeTabs: boolean;
  activitiesWaiting: number;
  projectsWaiting: number;
  onSwitchModeTab?: (t: MarkingTab) => void;
  onOpenCreate?: () => void;
  busy: boolean;
  onSelectAssignment: (id: number) => void;
  /** Told which hand-in is on the page; it may be told of the same one again. */
  onOpenWork?: (submissionId: number) => void;
  /** Keeps a mark the teacher hasn't finished; none in the sample. */
  onKeepMark?: KeepMark;
  /** Sends a hand-in back for changes. Rejects with the server's reason. */
  onDecideReview?: (id: number, decision: 'shared' | 'held') => void;
  deciding?: boolean;
  onReturnWork?: (submissionId: number, request: ReturnRequest) => Promise<void>;
  /** Opens how the class did on the work; the real app only. */
  onResults?: (assignmentId: number) => void;
  onSaveGrade: (
    submissionId: number,
    body: {
      score: number;
      feedback: string;
      rubric_scores?: Record<string, number>;
      levels?: ReturnType<typeof levelsToSave>;
      quick_comments?: string[];
      reason?: string;
    },
  ) => Promise<void>;
}

/** The marking board itself, drawn by the real page and by the sample; exported so its rules can be tested. */
export function TeacherSpeedGraderBoard({
  vm,
  embedded = false,
  initialSubmissionId,
  showModeTabs,
  activitiesWaiting,
  projectsWaiting,
  onSwitchModeTab,
  onOpenCreate,
  busy,
  onSelectAssignment,
  onOpenWork,
  onKeepMark,
  onDecideReview,
  deciding = false,
  onReturnWork,
  onSaveGrade,
  onResults,
}: BoardProps) {
  const { wide } = useShell();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [chips, chipPlaced] = useOpenTabInView(String(vm.activeAssignment?.id ?? ''));

  const [queueFilter, setQueueFilter] = useState<QueueFilter>('toGrade');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(initialSubmissionId ?? null);
  const [showHighlights, setShowHighlights] = useState(true);
  const [studentViewOpen, setStudentViewOpen] = useState(false);
  const [returning, setReturning] = useState(false);
  const [picked, setPicked] = useState<{ readonly work: number; readonly attempt: number } | null>(null);

  // Per-submission draft overrides (keyed by submission id; avoids setState-in-effect).
  const [drafts, setDrafts] = useState<Record<number, MarkInHand>>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const marks = useKeptMarks(onKeepMark, (e) => setSaveError(e instanceof Error ? e.message : 'Your mark could not be kept.'));

  const filteredQueue = useMemo(
    () => filterQueue(vm.submissions, queueFilter, query),
    [vm.submissions, queueFilter, query],
  );

  const currentSub = useMemo(() => {
    if (selectedId !== null) {
      const exact = vm.submissions.find((s) => s.id === selectedId);
      if (exact) return exact;
    }
    return filteredQueue[0] ?? vm.submissions[0] ?? null;
  }, [filteredQueue, selectedId, vm.submissions]);

  /** A set past paper is marked answer by answer against its own guide, not on a rubric. */
  const isPaper = vm.activeAssignment?.isPaper ?? false;
  const openId = isPaper ? null : (currentSub?.id ?? null);
  useEffect(() => {
    if (openId !== null) onOpenWork?.(openId);
  }, [openId, onOpenWork]);

  const currentIdx = useMemo(
    () => (currentSub ? vm.submissions.findIndex((s) => s.id === currentSub.id) : -1),
    [currentSub, vm.submissions],
  );

  const activeDraft = useMemo<MarkInHand>(() => {
    if (!currentSub) return { rubric: {}, feedback: '', quickSelected: {}, reason: '' };
    const existing = drafts[currentSub.id];
    if (existing) return existing;
    const opening = openingMark(currentSub);
    return { ...opening, quickSelected: Object.fromEntries(opening.quickComments.map((q) => [q, true])) as Record<string, boolean> };
  }, [currentSub, drafts]);

  const { rubric, feedback, quickSelected, reason } = activeDraft;

  const updateDraft = (
    updater: (cur: MarkInHand) => MarkInHand,
  ) => {
    if (!currentSub) return;
    const next = updater(activeDraft);
    setSaveError(null);
    setDrafts((prev) => ({ ...prev, [currentSub.id]: next }));
    marks.keep(currentSub.id, toKeep(next, leftToMark(criteria, maxes, next.rubric).length === 0));
  };

  /** The return that has this work back with its learner: it can't be marked until they hand it in again. */
  const back = currentSub ? withLearner(currentSub) : null;
  const maxScore = currentSub?.maxScore ?? vm.activeAssignment?.maxScore ?? 100;
  const criteria = rubricFor(currentSub);
  const maxes = criterionMaxes(maxScore, criteria);
  const totalScore = sumRubric(rubric);
  const countsTowards = outcomeLevels(criteria, rubric);
  const left = leftToMark(criteria, maxes, rubric);
  /** All of the work is marked, so it can go to the learner. Until then the mark is held (Edwin, 31 December 2026). */
  const finished = left.length === 0;
  /** The learner has a mark already: a different one goes to them only with why it changed. */
  const sent = currentSub ? sentMark(currentSub) : null;
  const changes = finished && sent !== null && totalScore !== sent;
  const unexplained = changes && !reason.trim();
  const attempt = currentSub ? (currentSub.attempts.find((a) => picked?.work === currentSub.id && a.number === picked.attempt) ?? currentSub.attempts.at(-1)) : undefined;
  /** An attempt before the newest, open to be read; the mark is always for the newest. */
  const earlier = attempt && attempt !== currentSub?.attempts.at(-1) ? attempt : null;
  const begun = Object.keys(rubric).length > 0;
  // Work has no band until all of it is marked: a mark is the teacher's to give.
  const band = finished ? gradeBand(totalScore, maxScore, vm.bands) : begun ? UNFINISHED_BAND : UNSCORED_BAND;
  const totalText = begun ? String(totalScore) : '–';
  const toMark = criteria.filter((c) => maxes[c.key] > 0).length;

  function adjustCriterion(key: string, delta: number) {
    updateDraft((cur) => {
      const nextVal = Math.min(maxes[key], Math.max(0, (cur.rubric[key] ?? 0) + delta));
      return { ...cur, rubric: { ...cur.rubric, [key]: nextVal } };
    });
  }

  function setFeedbackText(text: string) {
    updateDraft((cur) => ({ ...cur, feedback: text }));
  }

  function toggleQuickComment(text: string) {
    updateDraft((cur) => {
      const nextOn = !cur.quickSelected[text];
      const nextFeedback =
        nextOn && !cur.feedback.includes(text)
          ? cur.feedback.trim()
            ? `${cur.feedback.trim()} ${text}`
            : text
          : cur.feedback;
      return {
        ...cur,
        feedback: nextFeedback,
        quickSelected: { ...cur.quickSelected, [text]: nextOn },
      };
    });
  }

  const place = useNextInSight(currentSub?.id ?? null, true, !wide);

  function stepSubmission(delta: number) {
    if (vm.submissions.length === 0) return;
    const baseIdx = currentIdx >= 0 ? currentIdx : 0;
    const nextIdx = (baseIdx + delta + vm.submissions.length) % vm.submissions.length;
    setSelectedId(vm.submissions[nextIdx].id);
  }

  /** The next learner whose work waits for the teacher, after the one on the page. */
  const nextToMark = () => {
    const at = Math.max(0, currentIdx);
    return [...vm.submissions.slice(at + 1), ...vm.submissions.slice(0, at)].find((s) => s.status !== 'graded' && s.status !== 'returned');
  };

  async function handleHold(advanceNext: boolean) {
    if (!currentSub || back) return;
    setSaveError(null);
    if (!(await marks.keepNow(currentSub.id, toKeep(activeDraft, finished)))) return;
    const next = advanceNext ? nextToMark() : undefined;
    if (next) setSelectedId(next.id);
    else setSelectedId(currentSub.id);
    toast(`Draft kept for ${currentSub.studentName}${next ? ` · Next: ${next.studentName}` : ''}`);
  }

  async function handleSubmit(advanceNext: boolean) {
    if (!currentSub || !finished || back || unexplained) return;
    setSaveError(null);
    // Work that is sent leaves the "To Grade" list; the page stays on it unless the teacher asked for the next learner.
    setSelectedId(currentSub.id);
    const chosenQuick = chosen(quickSelected);
    const finalFeedback =
      feedback.trim() ||
      (chosenQuick.length > 0 ? chosenQuick.join(' ') : `Scored ${totalScore}/${maxScore} ${'level' in band && band.level ? ` (${band.level})` : ''}.`);

    try {
      await marks.settle();
      await onSaveGrade(currentSub.id, {
        score: totalScore,
        feedback: finalFeedback,
        rubric_scores: Object.fromEntries(criteria.map((c) => [c.key, rubric[c.key] ?? 0])),
        ...(countsTowards.length > 0 ? { levels: levelsToSave(countsTowards) } : {}),
        quick_comments: chosenQuick,
        ...(changes ? { reason: reason.trim() } : {}),
      });
      setDrafts((prev) => (prev[currentSub.id] ? { ...prev, [currentSub.id]: { ...prev[currentSub.id], reason: '' } } : prev));
      if (advanceNext) {
        const nextUngraded = nextToMark();
        if (nextUngraded) {
          setSelectedId(nextUngraded.id);
          toast(`Sent to ${currentSub.studentName} (${totalScore}/${maxScore}) · Next: ${nextUngraded.studentName}`);
        } else {
          toast(`Sent to ${currentSub.studentName} (${totalScore}/${maxScore}) · Queue complete!`);
        }
      } else {
        toast(`Sent to ${currentSub.studentName} (${totalScore}/${maxScore}).`);
      }
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'Could not save grade.');
      marks.keep(currentSub.id, toKeep(activeDraft, finished));
    }
  }

  const openCreate = () => {
    if (onOpenCreate) onOpenCreate();
    else router.push('/teach/assignments/new' as Href);
  };

  const inner = (
    <>
      {showModeTabs && onSwitchModeTab ? (
        <MarkingTopTabs
          active="assignments"
          assignmentsWaiting={vm.counts.waiting ?? vm.counts.toGrade}
          activitiesWaiting={activitiesWaiting}
          projectsWaiting={projectsWaiting}
          onChange={onSwitchModeTab}
        />
      ) : null}

      {/* Header Strip */}
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <Type role={embedded ? 'cardTitle' : 'sectionTitle'}>Speed-Grader</Type>
          <Type role="meta">
            {vm.activeAssignment
              ? `${vm.activeAssignment.title} · ${formatDueLabel(vm.activeAssignment.dueAt)} · ${vm.counts.graded}/${vm.counts.total} graded`
              : 'Review student work, apply rubric marks, and share rapid feedback.'}
          </Type>
        </View>

        <View style={styles.headerActions}>
          {vm.submissions.length > 0 ? (
            <View style={styles.stepperGroup}>
              <Tap label="Previous student" onPress={() => stepSubmission(-1)} disabled={vm.submissions.length < 2} style={[styles.stepperBtn, vm.submissions.length < 2 && styles.stepperOff]}>
                <Icon name="chevronLeft" size={14} color={Maple.navy} />
              </Tap>
              <View style={styles.stepperLabel}>
                <Type role="meta">
                  {currentIdx + 1} of {vm.submissions.length}
                </Type>
              </View>
              <Tap label="Next student" onPress={() => stepSubmission(1)} disabled={vm.submissions.length < 2} style={[styles.stepperBtn, vm.submissions.length < 2 && styles.stepperOff]}>
                <Icon name="chevronRight" size={14} color={Maple.navy} />
              </Tap>
            </View>
          ) : null}

          {onResults && vm.activeAssignment && vm.submissions.length > 0 ? (
            <Button label="Class Results" icon="chart" variant="secondary" compact onPress={() => onResults(vm.activeAssignment?.id ?? 0)} />
          ) : null}

          {currentSub ? (
            <Button
              label="Student View"
              icon="cap"
              variant="secondary"
              compact
              onPress={() => setStudentViewOpen(true)}
            />
          ) : null}

          {!embedded ? (
            <Button
              label="New Assignment"
              icon="plus"
              variant="secondary"
              compact
              onPress={openCreate}
            />
          ) : null}
        </View>
      </View>

      {/* Assignment Switcher Chips */}
      {vm.assignments.length > 1 ? (
        <ScrollView ref={chips} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.assignRow}>
          {vm.assignments.slice(0, 8).map((a) => {
            const on = vm.activeAssignment?.id === a.id;
            const waiting = Math.max(0, a.totalSubmissions - a.gradedCount);
            return (
              <Tap
                key={a.id}
                hint="Switches to this assignment"
                onLayout={chipPlaced(String(a.id))}
                selected={on}
                onPress={() => {
                  onSelectAssignment(a.id);
                  setSelectedId(null);
                  setQueueFilter(waiting > 0 ? 'toGrade' : 'all');
                }}
                style={[styles.assignPill, on && styles.assignPillOn]}>
                <Text style={[TypeScale.meta, { color: on ? Maple.blue : Maple.navy }]} numberOfLines={1}>
                  {a.title}
                </Text>
                <Badge label={`${a.gradedCount}/${a.totalSubmissions}`} tone={waiting > 0 ? 'warning' : 'good'} />
              </Tap>
            );
          })}
        </ScrollView>
      ) : null}

      {!vm.activeAssignment || vm.submissions.length === 0 ? (
        <Panel>
          <EmptyState
            icon="check"
            title="No submissions to mark yet"
            body="When learners hand in work for your assignments, their papers appear here for rapid rubric grading."
            action={
              <Button
                label="Create Assignment"
                icon="plus"
                onPress={openCreate}
              />
            }
          />
        </Panel>
      ) : (
        /* Main 3-Column Studio */
        <View style={[styles.studio, wide && styles.studioWide]}>
          {/* COLUMN 1: Submissions Queue */}
          <Panel style={[styles.queuePanel, wide && styles.queuePanelWide]}>
            <View style={styles.queueTabs} accessibilityRole="tablist">
              {(
                [
                  { key: 'toGrade', label: `To Grade (${vm.counts.toGrade})` },
                  { key: 'graded', label: `Graded (${vm.counts.graded})` },
                  { key: 'all', label: `All (${vm.counts.total})` },
                ] as const
              ).map((t) => {
                const on = queueFilter === t.key;
                return (
                  <Tap
                    key={t.key}
                    role="tab"
                    label={t.label}
                    selected={on}
                    onPress={() => setQueueFilter(t.key)}
                    style={[styles.queueTab, on && styles.queueTabOn]}>
                    <Text style={[TypeScale.meta, { color: on ? Maple.blue : Maple.muted }]} numberOfLines={1}>
                      {t.label}
                    </Text>
                  </Tap>
                );
              })}
            </View>

            <View style={styles.searchWrap}>
              <Icon name="search" size={14} color={Maple.muted} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Search students..."
                placeholderTextColor={Maple.muted}
                accessibilityLabel="Search students in marking queue"
                style={styles.searchInput}
              />
              {query ? (
                <Tap label="Clear search" onPress={() => setQuery('')}>
                  <Icon name="close" size={13} color={Maple.muted} />
                </Tap>
              ) : null}
            </View>

            <View style={styles.queueList}>
              {filteredQueue.length === 0 ? (
                <View style={styles.emptyQueue}>
                  <Type role="meta">No submissions in this filter.</Type>
                  {queueFilter !== 'all' ? (
                    <Tap hint="Shows every submission" onPress={() => setQueueFilter('all')}>
                      <Text style={[TypeScale.meta, { color: Maple.blue }]}>View all ({vm.counts.total})</Text>
                    </Tap>
                  ) : null}
                </View>
              ) : (
                filteredQueue.map((sub) => {
                  const active = currentSub?.id === sub.id;
                  return (
                    <Tap
                      key={sub.id}
                      hint="Opens their submission"
                      selected={active}
                      onPress={() => setSelectedId(sub.id)}
                      style={[styles.subCard, active && styles.subCardActive]}>
                      {sub.avatar ? (
                        <Image decorative source={sub.avatar} style={styles.avatar} contentFit="cover" />
                      ) : (
                        <View style={styles.avatarFallback}>
                          <Text aria-hidden style={[TypeScale.meta, { color: Maple.blue }]}>{initialsOf(sub.studentName)}</Text>
                        </View>
                      )}
                      <View style={styles.flexOne}>
                        <View style={styles.subTopRow}>
                          <Text
                            style={[TypeScale.label, styles.flexOne, { color: active ? Maple.blue : Maple.navy }]}
                            numberOfLines={1}>
                            {sub.studentName}
                          </Text>
                          {sub.score !== null ? (
                            <Text style={[TypeScale.meta, { color: Maple.navy }]}>
                              {sub.score}/{sub.maxScore}
                            </Text>
                          ) : null}
                        </View>
                        <View style={styles.subBottomRow}>
                          <Badge label={standingLabel(sub)} tone={statusTone(sub)} />
                          {lateNow(sub) ? <Badge label="Late" tone="warning" /> : null}
                          <Type role="meta" lines={1} style={styles.flexOne}>
                            {sub.filename || formatSubmittedTime(sub.submittedAt)}
                          </Type>
                        </View>
                      </View>
                    </Tap>
                  );
                })
              )}
            </View>
          </Panel>

          {wide ? null : <View ref={place} collapsable={false} style={styles.workStart} />}
          {isPaper && currentSub ? (
            <PaperMarking key={currentSub.id} work={currentSub} onSending={() => setSelectedId(currentSub.id)} />
          ) : (
            <>
              {/* COLUMN 2: Student Work & Worked Steps Viewer */}
              <Panel style={styles.paperPanel}>
                {currentSub ? (
                  <>
                    <View style={styles.paperTop}>
                      <View style={styles.paperHead}>
                        <View testID="work-head-words" style={styles.paperHeadWords}>
                          <View style={styles.paperTitleRow}>
                            <Type role="cardTitle">{currentSub.studentName}</Type>
                            <Badge label={standingLabel(currentSub)} tone={statusTone(currentSub)} />
                          </View>
                          <Type role="meta">
                            {formatSubmittedTime(currentSub.submittedAt)}
                            {lateNow(currentSub) ? ` · ${lateNow(currentSub)} after it was due` : ''}
                            {currentSub.filename ? ` · ${currentSub.filename}` : ''}
                          </Type>
                        </View>

                        {onReturnWork && !back && currentSub.status !== 'graded' ? (
                          <Tap onPress={() => setReturning(true)} style={styles.returnButton}>
                            <Icon name="undo" size={14} color={Maple.navy} />
                            <Text style={[TypeScale.meta, styles.returnText]}>Return for changes</Text>
                          </Tap>
                        ) : null}
                        <Tap
                          hint="Turns the rubric highlights on or off"
                          selected={showHighlights}
                          onPress={() => setShowHighlights((v) => !v)}
                          style={[styles.highlightToggle, showHighlights && styles.highlightToggleOn]}>
                          <Icon name="sparkle" size={13} color={showHighlights ? Maple.blue : Maple.muted} />
                          <Text style={[TypeScale.meta, { color: showHighlights ? Maple.blue : Maple.muted }]}>
                            {showHighlights ? 'Check Hints On' : 'Check Hints Off'}
                          </Text>
                        </Tap>
                      </View>

                      {attempt ? <AttemptsCard attempts={currentSub.attempts} open={attempt} onOpen={(number) => setPicked({ work: currentSub.id, attempt: number })} /> : null}

                      {vm.activeAssignment.instructions ? (
                        <View style={styles.promptBox}>
                          <Type role="label">Assignment Prompt</Type>
                          <Type role="meta">{vm.activeAssignment.instructions}</Type>
                        </View>
                      ) : null}

                      {back ? <WithLearnerNote work={back} name={currentSub.studentName} /> : null}

                      {/* Worked Steps Sheet */}
                      {earlier ? (
                        earlier.handIn ? (
                          <HandInWork key={earlier.number} work={earlier.handIn} name={currentSub.studentName} title={vm.activeAssignment.title} />
                        ) : (
                          <Type role="body">{earlier.answerText || 'No written answer was included with this attempt.'}</Type>
                        )
                      ) : currentSub.handIn ? (
                        <HandInWork work={currentSub.handIn} name={currentSub.studentName} title={vm.activeAssignment.title} />
                      ) : currentSub.steps.length > 0 ? (
                        <View style={styles.stepsList}>
                          {currentSub.steps.map((st, idx) => {
                            const needsCheck = /check|cannot|sign|error/i.test(st.highlight);
                            return (
                              <View key={idx} style={styles.stepCard}>
                                <Type role="label">{st.question}</Type>
                                <View style={styles.workingBox}>
                                  <Type role="bodySecondary">{st.working}</Type>
                                </View>
                                <View style={styles.answerRow}>
                                  <Type role="meta">Student answer:</Type>
                                  <Text style={[TypeScale.label, { color: Maple.navy }]}>{st.answer}</Text>
                                </View>
                                {showHighlights && st.highlight ? (
                                  <View
                                    style={[
                                      styles.hintBox,
                                      needsCheck ? styles.hintBoxWarn : styles.hintBoxGood,
                                    ]}>
                                    <Icon
                                      name={needsCheck ? 'alert' : 'check'}
                                      size={13}
                                      color={needsCheck ? Maple.warningText : Maple.successText}
                                    />
                                    <Text
                                      style={[
                                        TypeScale.meta,
                                        styles.flexOne,
                                        { color: needsCheck ? Maple.warningText : Maple.successText },
                                      ]}>
                                      {st.highlight}
                                    </Text>
                                  </View>
                                ) : null}
                              </View>
                            );
                          })}
                        </View>
                      ) : (
                        <View style={styles.plainAnswerCard}>
                          <Type role="label">Submitted Answer</Type>
                          <Type role="body">
                            {currentSub.answerText || 'No written answer was included with this submission.'}
                          </Type>
                        </View>
                      )}
                      {earlier ? null : <EarlierAnswers answers={earlierAnswers(currentSub)} name={currentSub.studentName} title={vm.activeAssignment.title} />}
                      {currentSub.peer ? <PeerReviewsCard reviewed={currentSub.peer} name={currentSub.studentName} marked={currentSub.status === 'graded'} onDecide={onDecideReview} busy={deciding} /> : null}
                      {currentSub.shared ? <SharedWording found={currentSub.shared} onOpen={setSelectedId} /> : null}
                    </View>

                    <View style={styles.paperFooter}>
                      <Type role="meta" lines={1} style={styles.flexOne}>
                        Paper {currentIdx + 1} of {vm.submissions.length}
                        {currentSub.steps.length > 0
                          ? ` · ${currentSub.steps.length} worked step${currentSub.steps.length === 1 ? '' : 's'}`
                          : ''}
                        {finished ? ` · Rubric total ${totalScore}/${maxScore}` : begun ? ` · ${toMark - left.length} of ${toMark} criteria marked` : ' · Rubric total not scored yet'}
                      </Type>
                      <View style={styles.paperFooterActions}>
                        <Button
                          label="Previous"
                          variant="secondary"
                          compact
                          onPress={() => stepSubmission(-1)}
                        />
                        <Button
                          label="Next"
                          variant="secondary"
                          compact
                          onPress={() => stepSubmission(1)}
                        />
                      </View>
                    </View>
                  </>
                ) : null}
              </Panel>

              {/* COLUMN 3: Rubric & Rapid Feedback Studio */}
              <Panel style={[styles.rubricPanel, wide && styles.rubricPanelWide]}>
                {currentSub ? (
                  <>
                    <View style={styles.rubricTop}>
                      {/* Live Score Banner */}
                      <View style={styles.scoreHero}>
                        <View style={styles.flexOne}>
                          <Type role="meta">Total Score</Type>
                          <View style={styles.scoreNumberRow}>
                            <Type role="pageTitle" heading={false}>
                              {totalText}
                            </Type>
                            <Type role="meta">/ {maxScore}</Type>
                          </View>
                        </View>
                        <Badge label={band.label} tone={band.tone} />
                      </View>

                      {currentSub.suggestedScore !== null && currentSub.status === 'ai_scored' ? (
                        <View style={styles.suggestedBar}>
                          <Icon name="sparkle" size={13} color={Maple.blue} />
                          <Type role="meta" style={styles.flexOne}>
                            Pre-scored suggestion: {currentSub.suggestedScore}/{maxScore}. Adjust rubric below to confirm.
                          </Type>
                        </View>
                      ) : null}

                      <CountsTowards levels={countsTowards} />

                      {/* Rubric Criteria Steppers */}
                      <View style={styles.rubricList}>
                        <Type role="label">Rubric Breakdown</Type>
                        {criteria.map((cr) => {
                          const val = rubric[cr.key] ?? 0;
                          const max = maxes[cr.key];
                          const pct = max > 0 ? Math.round((val / max) * 100) : 0;
                          return (
                            <View key={cr.key} style={styles.criterionCard}>
                              <View style={styles.criterionTop}>
                                <View style={styles.flexOne}>
                                  <Type role="label">{cr.title}</Type>
                                  {cr.description ? <Type role="meta">{cr.description}</Type> : null}
                                </View>
                                <View style={styles.critStepper}>
                                  <StepTap
                                    label={`Decrease ${cr.title}`}
                                    onStep={() => adjustCriterion(cr.key, -1)}
                                    style={styles.critBtn}>
                                    <Text style={[TypeScale.label, { color: Maple.navy }]}>−</Text>
                                  </StepTap>
                                  <Text accessibilityLiveRegion="polite" style={[TypeScale.label, styles.critScore, { color: Maple.navy }]}>
                                    {rubric[cr.key] ?? '–'}/{max}
                                  </Text>
                                  <StepTap
                                    label={`Increase ${cr.title}`}
                                    onStep={() => adjustCriterion(cr.key, 1)}
                                    style={styles.critBtn}>
                                    <Text style={[TypeScale.label, { color: Maple.navy }]}>+</Text>
                                  </StepTap>
                                </View>
                              </View>
                              <View style={styles.barTrack}>
                                <View
                                  style={[
                                    styles.barFill,
                                    {
                                      width: `${pct}%`,
                                      backgroundColor: pct >= CARRY_ON_FROM ? Maple.successText : Maple.warning,
                                    },
                                  ]}
                                />
                              </View>
                            </View>
                          );
                        })}
                      </View>

                      {/* Quick Comment Chips */}
                      <View style={styles.sectionBlock}>
                        <Type role="label">Quick Comments</Type>
                        <View style={styles.quickGrid}>
                          {QUICK_COMMENTS.map((text) => {
                            const on = Boolean(quickSelected[text]);
                            return (
                              <Tap
                                key={text}
                                label={text}
                                selected={on}
                                onPress={() => toggleQuickComment(text)}
                                style={[styles.quickChip, on && styles.quickChipOn]}>
                                <Text style={[TypeScale.meta, { color: on ? Maple.blue : Maple.body }]}>{text}</Text>
                              </Tap>
                            );
                          })}
                        </View>
                      </View>

                      {/* Written Feedback */}
                      <Field
                        label="Teacher feedback"
                        value={feedback}
                        onChangeText={setFeedbackText}
                        multiline
                        placeholder="Share what went well and one clear next step..."
                      />

                      {changes ? (
                        <View style={styles.sectionBlock}>
                          <Field label="Why the mark changes" value={reason} onChangeText={(text) => updateDraft((cur) => ({ ...cur, reason: text }))} multiline maxLength={REASON_MAX} />
                          <Type role="meta">{`${firstName(currentSub.studentName)} and ${firstName(currentSub.studentName)}’s parent read this with the new mark. The old mark is kept.`}</Type>
                        </View>
                      ) : null}

                      <ErrorText message={saveError} />
                    </View>

                    <View style={styles.saveActions}>
                      {back ? <Type role="meta">{`This work is back with ${firstName(currentSub.studentName)}. Mark it once they hand it in again.`}</Type> : null}
                      {back || finished ? null : (
                        <Type role="meta">{`${toMark - left.length} of ${toMark} criteria marked. ${firstName(currentSub.studentName)} sees no mark until all are marked and you submit it.`}</Type>
                      )}
                      <Button
                        label={finished ? `${sent === null ? 'Submit' : 'Submit Change'} & Next Student` : 'Save Draft & Next Student'}
                        icon="check"
                        busy={busy}
                        disabled={back !== null || unexplained || !(finished || begun || feedback.trim())}
                        onPress={() => void (finished ? handleSubmit(true) : handleHold(true))}
                      />
                      <Button
                        label={finished ? (sent === null ? 'Submit' : 'Submit Change') : 'Save Draft'}
                        variant="secondary"
                        compact
                        busy={busy}
                        disabled={back !== null || unexplained || !(finished || begun || feedback.trim())}
                        onPress={() => void (finished ? handleSubmit(false) : handleHold(false))}
                      />
                    </View>
                  </>
                ) : null}
              </Panel>
            </>
          )}
        </View>
      )}

      {returning && currentSub && onReturnWork ? (
        <ReturnBox
          work={currentSub}
          title={vm.activeAssignment?.title ?? ''}
          onClose={() => setReturning(false)}
          onReturn={async (request) => {
            marks.send();
            await marks.settle();
            await onReturnWork(currentSub.id, request);
            toast(`Returned to ${currentSub.studentName}.`);
          }}
        />
      ) : null}

      {/* Student Feedback Preview Sheet */}
      <Sheet
        visible={studentViewOpen}
        onClose={() => setStudentViewOpen(false)}
        title={currentSub ? `Student View · ${currentSub.studentName}` : 'Student View'}>
        {currentSub && isPaper ? <PaperStudentView work={currentSub} /> : null}
        {currentSub && !isPaper ? (
          <View style={styles.sheetBody}>
            <View style={styles.scoreHero}>
              <View style={styles.flexOne}>
                <Type role="meta">{vm.activeAssignment?.title}</Type>
                <Type role="sectionTitle">
                  {totalText} / {maxScore}
                </Type>
              </View>
              <Badge label={band.label} tone={band.tone} />
            </View>
            <View style={styles.sectionBlock}>
              <Type role="label">Rubric Summary</Type>
              {criteria.map((cr) => (
                <View key={cr.key} style={styles.previewRow}>
                  <Type role="meta">{cr.title}</Type>
                  <Text style={[TypeScale.label, { color: Maple.navy }]}>
                    {rubric[cr.key] ?? '–'}/{maxes[cr.key]}
                  </Text>
                </View>
              ))}
            </View>
            <View style={styles.sectionBlock}>
              <Type role="label">Feedback Visible to Student</Type>
              <Type role="bodySecondary">
                {feedback.trim() || 'No written feedback entered yet.'}
              </Type>
            </View>
          </View>
        ) : null}
      </Sheet>
    </>
  );

  if (embedded) return <View style={styles.embeddedWrap}>{inner}</View>;

  return (
    <ScrollHost.Provider value={scroll}>
      <PageScroll ref={scroll} style={styles.scroll} contentContainerStyle={styles.container}>
        {inner}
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
  embeddedWrap: { gap: Space.md },
  retryRow: { marginTop: Space.sm, alignSelf: 'flex-start' },

  modeTabPanel: { paddingVertical: 0, paddingHorizontal: Space.sm },
  modeTabList: { gap: Space.md },
  modeTab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    paddingVertical: Space.sm,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  modeTabOn: { borderBottomColor: Maple.blue },

  headerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.sm,
  },
  headerLeft: { flex: 1, minWidth: 220, gap: 2 },
  // No wider than the page, so its buttons go to a second line on a phone.
  headerActions: { maxWidth: '100%', flexShrink: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.xs },

  stepperGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
    overflow: 'hidden',
  },
  stepperOff: { opacity: 0.4 },
  stepperBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  stepperLabel: {
    paddingHorizontal: Space.sm,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: Maple.border,
    height: 32,
    justifyContent: 'center',
  },

  assignRow: { gap: Space.xs },
  assignPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    maxWidth: 280,
    paddingHorizontal: Space.sm,
    paddingVertical: Space.xs,
    borderRadius: Radii.card,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
  },
  assignPillOn: { backgroundColor: Maple.blueSelected, borderColor: Maple.blueLine },

  studio: { gap: Space.md },
  // Marks where the learner's work starts, and takes back the gap it adds.
  workStart: { marginBottom: -Space.md },
  studioWide: { flexDirection: 'row', alignItems: 'stretch' },

  /* Left Queue */
  queuePanel: { padding: Space.sm, gap: Space.sm },
  queuePanelWide: { width: 286 },
  queueTabs: { flexDirection: 'row', gap: Space.xxs },
  queueTab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Space.xxs,
    paddingVertical: Space.xs,
    borderRadius: Radii.control,
  },
  queueTabOn: { backgroundColor: Maple.blueSelected },

  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    height: 34,
    paddingHorizontal: Space.sm,
    borderRadius: Radii.control,
    backgroundColor: Maple.canvas,
    borderWidth: 1,
    borderColor: Maple.border,
  },
  searchInput: {
    flex: 1,
    color: Maple.navy,
    fontSize: TypeScale.meta.fontSize,
    alignSelf: 'stretch',
    paddingVertical: 0,
  },

  queueList: { gap: Space.xs },
  emptyQueue: { paddingVertical: Space.md, alignItems: 'center', gap: Space.xs },
  subCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    padding: Space.xs,
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
  },
  subCardActive: { backgroundColor: Maple.blueSelected, borderColor: Maple.blue },
  avatar: { width: 32, height: 32, borderRadius: Radii.pill },
  avatarFallback: {
    width: 32,
    height: 32,
    borderRadius: Radii.pill,
    backgroundColor: Maple.blueSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subTopRow: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  subBottomRow: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, marginTop: 2 },

  /* Center Paper */
  paperPanel: { flex: 1, minWidth: 0, padding: Space.md, gap: Space.md, justifyContent: 'space-between' },
  paperTop: { gap: Space.md },
  paperFooter: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.sm,
    paddingTop: Space.sm,
    borderTopWidth: 1,
    borderTopColor: Maple.border,
  },
  paperFooterActions: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  paperHead: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.sm,
    borderBottomWidth: 1,
    borderBottomColor: Maple.border,
    paddingBottom: Space.sm,
  },
  paperHeadWords: { flexGrow: 1, flexShrink: 1, flexBasis: 220, minWidth: 220 },
  paperTitleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.xs },
  highlightToggle: {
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
  returnButton: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, minHeight: 34, paddingHorizontal: Space.sm, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.borderStrong, backgroundColor: Maple.surface },
  returnText: { color: Maple.navy, fontWeight: '600' },
  highlightToggleOn: { backgroundColor: Maple.blueSelected, borderColor: Maple.blueLine },

  promptBox: {
    padding: Space.sm,
    borderRadius: Radii.control,
    backgroundColor: Maple.canvas,
    gap: 2,
  },

  stepsList: { gap: Space.sm },
  stepCard: {
    padding: Space.sm,
    borderRadius: Radii.card,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
    gap: Space.xs,
  },
  workingBox: {
    padding: Space.sm,
    borderRadius: Radii.control,
    backgroundColor: Maple.canvas,
  },
  answerRow: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  hintBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Space.xs,
    padding: Space.xs,
    borderRadius: Radii.control,
  },
  hintBoxGood: { backgroundColor: Maple.successSoft },
  hintBoxWarn: { backgroundColor: Maple.warningSoft },
  plainAnswerCard: {
    padding: Space.md,
    borderRadius: Radii.card,
    backgroundColor: Maple.canvas,
    gap: Space.xs,
  },

  /* Right Rubric */
  rubricPanel: { padding: Space.md, gap: Space.md, justifyContent: 'space-between' },
  rubricPanelWide: { width: 330 },
  rubricTop: { gap: Space.md },
  scoreHero: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Space.sm,
    padding: Space.sm,
    borderRadius: Radii.card,
    backgroundColor: Maple.blueSoft,
    borderWidth: 1,
    borderColor: Maple.blueLine,
  },
  scoreNumberRow: { flexDirection: 'row', alignItems: 'baseline', gap: Space.xxs },
  suggestedBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    padding: Space.xs,
    borderRadius: Radii.control,
    backgroundColor: Maple.blueSelected,
  },

  rubricList: { gap: Space.xs },
  criterionCard: {
    padding: Space.sm,
    borderRadius: Radii.control,
    backgroundColor: Maple.canvas,
    gap: Space.xs,
  },
  criterionTop: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  critStepper: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs },
  critBtn: {
    width: 26,
    height: 26,
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  critScore: { minWidth: 38, textAlign: 'center' },
  barTrack: {
    height: 5,
    borderRadius: Radii.pill,
    backgroundColor: Maple.border,
    overflow: 'hidden',
  },
  barFill: { height: '100%', borderRadius: Radii.pill },

  sectionBlock: { gap: Space.xs },
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  quickChip: {
    paddingHorizontal: Space.xs,
    paddingVertical: Space.xxs,
    borderRadius: Radii.control,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
  },
  quickChipOn: { backgroundColor: Maple.blueSelected, borderColor: Maple.blueLine },

  saveActions: { gap: Space.xs },
  sheetBody: { gap: Space.md },
  previewRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: Space.xxs,
    borderBottomWidth: 1,
    borderBottomColor: Maple.canvas,
  },
});
