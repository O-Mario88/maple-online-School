import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { Avatar, Body, Button, Card, EmptyState, ErrorText, Field, Grid, Loading, Row, Screen, Tabs } from '@/components/ui';
import { ActivityMarking } from '@/features/teacher/activities/ActivityMarking';
import { useWaitingActivityWork } from '@/features/teacher/activities/activities-api';
import { ProjectMarking } from '@/features/teacher/activities/ProjectMarking';
import { useWaitingTeams } from '@/features/teacher/activities/projects-api';
import { useAssignment, useGrades, useGradeSubmission, useSubmissions } from '@/lib/learning/queries';
import type { Submission } from '@/lib/learning/types';
import { scoreProblem, submittedAnswer, toMark, trimDecimal } from '@/lib/learning/work';
import { toast } from '@/lib/toast';

/** One submission: the learner's answer beside the mark and comment. */
function MarkOne({ s, waiting, onDone }: { s: Submission; waiting: number; onDone: () => void }) {
  const assignment = useAssignment(s.assessment);
  const grade = useGradeSubmission();
  const [score, setScore] = useState('');
  const [comment, setComment] = useState('');
  const [tried, setTried] = useState(false);
  const max = assignment.data?.max_score ?? '0';
  const problem = scoreProblem(score, max);
  const name = s.student_name ?? 'Learner';
  const handedIn = s.submitted_at ? ` · handed in ${new Date(s.submitted_at).toLocaleDateString()}` : '';

  const save = async () => {
    setTried(true);
    if (problem) return;
    const marked = await grade.submit({ submission: s.id, score: String(Number(score)), feedback: comment.trim() });
    if (marked.status !== 'done') return;
    toast(`Marked ${name}’s work.`);
    onDone();
  };

  return (
    <Grid min={340}>
      <Card title={name} subtitle={`${s.assessment_title ?? assignment.data?.title ?? 'Assignment'}${handedIn}`} action={<Avatar name={name} size={36} />}>
        <Body>{submittedAnswer(s) || 'No written answer.'}</Body>
      </Card>
      <Card title="Mark" subtitle={assignment.data ? `Out of ${trimDecimal(max)}` : undefined} icon="check">
        <Field label="Score" value={score} onChangeText={setScore} keyboardType="decimal-pad" placeholder={`0 to ${trimDecimal(max)}`} />
        <Field label="Comment" value={comment} onChangeText={setComment} multiline maxLength={5000} placeholder="What went well, and one thing to fix" />
        <ErrorText message={(tried ? problem : null) ?? grade.error?.message} />
        <Button label="Save and next" busyLabel="Saving…" icon="check" onPress={save} busy={grade.busy} disabled={!assignment.data} />
        <Row title={`${waiting} waiting`} detail="Oldest first" />
      </Card>
    </Grid>
  );
}

type MarkingTab = 'assignments' | 'activities' | 'projects';
const TABS: readonly MarkingTab[] = ['assignments', 'activities', 'projects'];

/**
 * Marking on the real API: work waiting to be marked, oldest first, one at a time. Assignments, Activities of
 * Integration (`?tab=activities`) and Project Work (`?tab=projects`) each have a tab, with what is waiting in each.
 */
export function LiveMarking() {
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  const submissions = useSubmissions();
  const grades = useGrades();
  const activityWork = useWaitingActivityWork();
  const teams = useWaitingTeams();
  const queue = submissions.data && grades.data ? toMark(submissions.data, grades.data) : [];
  const active: MarkingTab = TABS.find((t) => t === tab) ?? 'assignments';
  const items = [
    { key: 'assignments' as const, label: 'Assignments', icon: 'clipboard' as const, count: queue.length || undefined },
    { key: 'activities' as const, label: 'Activities of Integration', icon: 'bulb' as const, count: activityWork.data?.length || undefined },
    { key: 'projects' as const, label: 'Project Work', icon: 'target' as const, count: teams.data?.length || undefined },
  ];

  return (
    <Screen width="wide" title="Marking" subtitle="Work waiting for you, oldest first">
      <Tabs items={items} active={active} onChange={(t) => router.setParams({ tab: t === 'assignments' ? undefined : t, id: undefined, work: undefined, team: undefined })} label="What to mark" scroll />
      {active === 'projects' ? <ProjectMarking /> : null}
      {active === 'activities' ? <ActivityMarking /> : null}
      {active === 'assignments' ? <AssignmentMarking queue={queue} pending={submissions.isPending || grades.isPending} error={submissions.error?.message ?? grades.error?.message} /> : null}
    </Screen>
  );
}

/** Assignment submissions waiting to be marked; a link to one (?id=) opens it first. */
function AssignmentMarking({ queue, pending, error }: { queue: Submission[]; pending: boolean; error?: string }) {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [skip, setSkip] = useState(0);
  const start = Math.max(0, queue.findIndex((s) => String(s.id) === id));
  const current = queue.length > 0 ? queue[(start + skip) % queue.length] : undefined;

  return (
    <>
      {pending ? <Loading label="Loading work to mark" /> : null}
      <ErrorText message={error} />
      {!pending && !current ? <EmptyState icon="check" title="All marked" body="New work from your learners appears here as they hand it in." /> : null}
      {current ? <MarkOne key={current.id} s={current} waiting={queue.length} onDone={() => setSkip(0)} /> : null}
      {queue.length > 1 ? <Button label="Skip to the next one" variant="secondary" onPress={() => setSkip((n) => n + 1)} /> : null}
    </>
  );
}
