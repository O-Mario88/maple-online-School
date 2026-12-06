/**
 * The Overview of a learner's Progress page (docs/curriculum-cbc.md, 7c; specification §50): the four measures across
 * their subjects, what is still to hand in (activities and assignments), what to work on next and why, teachers' latest
 * feedback, then their marks and published report cards as before.
 */
import { router } from 'expo-router';

import { Badge, Body, Card, Grid, Row, Section } from '@/components/ui';
import { KIND_LABELS, type LearnerProgress, REASON_LABELS, type Recommendation, STAGE_LABELS, sumMeasures, toDoLine, topicHref, workHref } from '@/lib/curriculum/progress';
import { dayMonthYear, dueLabel } from '@/lib/format/dates';
import { useAssignments, useGrades, useSubmissions } from '@/lib/learning/queries';
import { studentWork } from '@/lib/learning/work';
import { mySubjects, termAverage } from '@/lib/reports/marks';
import { useMySubjectMarks, useReports } from '@/lib/reports/queries';

import { MeasureTiles } from './MeasureTiles';

const MEASURES_NOTE =
  'Maple keeps these apart. Opening a book, watching a lesson or practising never counts as competency: only a teacher’s assessment of your work does.';

export function ProgressOverview({ progress }: { progress: LearnerProgress }) {
  return (
    <>
      <Section title="Across Your Subjects" description={MEASURES_NOTE}>
        <MeasureTiles measures={sumMeasures(progress.subjects)} about />
      </Section>
      {progress.recommendations.length > 0 ? (
        <Grid min={340}>
          <ToDo progress={progress} />
          <NextSteps recommendations={progress.recommendations} />
        </Grid>
      ) : (
        // With nothing flagged, the short note stacks under To Do rather than stretching empty beside it.
        <>
          <ToDo progress={progress} />
          <NextSteps recommendations={progress.recommendations} />
        </>
      )}
      <Feedback progress={progress} />
      <MarksAndReports />
    </>
  );
}

function ToDo({ progress }: { progress: LearnerProgress }) {
  const assignments = useAssignments();
  const submissions = useSubmissions();
  const grades = useGrades();
  const now = new Date();
  const pending = studentWork(assignments.data ?? [], submissions.data ?? [], grades.data ?? []).filter((w) => w.state === 'todo');
  const empty = progress.to_do.length === 0 && pending.length === 0;
  return (
    <Card title="To Do" subtitle="Work still to hand in" icon="clipboard">
      {empty ? <Body muted>You are all caught up.</Body> : null}
      {progress.to_do.map((t) => (
        <Row
          key={`activity-${t.activity_id}`}
          icon={t.state === 'returned' ? 'alert' : 'bulb'}
          title={t.title}
          detail={[KIND_LABELS[t.kind] ?? 'Activity', t.subject_name, toDoLine(t, now)].filter(Boolean).join(' · ')}
          badge={t.state === 'returned' ? <Badge label="Returned" tone="warning" /> : undefined}
          onPress={() => router.push(workHref(t.kind, t.subject_key, t.activity_id))}
        />
      ))}
      {pending.map((w) => (
        <Row
          key={`assignment-${w.assessmentId}`}
          icon="edit"
          title={w.title}
          detail={['Assignment', dueLabel(w.dueAt, now)].filter(Boolean).join(' · ')}
          onPress={() => router.push({ pathname: '/learn/assignments/[id]', params: { id: String(w.assessmentId) } })}
        />
      ))}
    </Card>
  );
}

function open(r: Recommendation) {
  if (r.exercise) router.push(workHref('exercise', r.subject_key, r.exercise.id));
  else if (r.activity) router.push(workHref(r.activity.kind ?? 'integration', r.subject_key, r.activity.id));
  else router.push(topicHref(r.subject_key, r.topic_id));
}

function nextStep(r: Recommendation): string {
  if (r.exercise) return `Practise: ${r.exercise.title}`;
  if (r.activity) return `Try: ${r.activity.title}`;
  return `Revisit ${r.topic_name}`;
}

function NextSteps({ recommendations }: { recommendations: Recommendation[] }) {
  return (
    <Card title="What To Work On Next" subtitle="From your teachers’ assessments and your practice" icon="target">
      {recommendations.length === 0 ? <Body muted>Nothing flagged yet. Outcomes appear here once a teacher assesses your work or your practice shows a gap.</Body> : null}
      {recommendations.map((r) => (
        <Row
          key={`${r.subject_key}-${r.outcome.id}`}
          icon="target"
          title={[r.outcome.code, r.outcome.description].filter(Boolean).join(' ')}
          detail={[REASON_LABELS[r.reason], r.subject_name, nextStep(r)].join(' · ')}
          onPress={() => open(r)}
        />
      ))}
    </Card>
  );
}

function Feedback({ progress }: { progress: LearnerProgress }) {
  if (progress.feedback.length === 0) return null;
  return (
    <Card title="Latest Feedback" subtitle="What your teachers wrote on your activities and projects" icon="chat">
      {progress.feedback.map((f, i) => (
        <Row
          key={`${f.activity_id}-${f.stage}-${i}`}
          icon="chat"
          title={`${f.title} · ${f.subject_name}`}
          detail={`“${f.feedback}” ${[f.by, f.at ? dayMonthYear(f.at) : ''].filter(Boolean).join(', ')}`}
          badge={<Badge label={STAGE_LABELS[f.stage] ?? 'Feedback'} tone="info" />}
          onPress={() => router.push(workHref(f.kind, f.subject_key, f.activity_id))}
        />
      ))}
    </Card>
  );
}

function MarksAndReports() {
  const marks = useMySubjectMarks();
  const reports = useReports();
  const subjects = mySubjects(marks.data ?? []);
  const avg = termAverage(marks.data ?? []);
  const published = (reports.data ?? []).filter((r) => r.is_published);
  return (
    <Grid min={340}>
      <Card title="Subject Marks" subtitle={avg != null ? `Term average ${avg}%` : 'Marks your teachers released this term'} icon="chart">
        {subjects.length === 0 ? <Body muted>Your subject marks appear here as teachers grade your work.</Body> : null}
        {subjects.map((s) => (
          <Row key={s.subject} icon="book" title={s.subject} detail={s.grade ? `Grade ${s.grade}` : 'Current term'} badge={<Badge label={`${Math.round(s.score)}%`} tone={s.score >= 70 ? 'good' : 'info'} />} />
        ))}
      </Card>
      <Card title="Report Cards" subtitle="Published by your school" icon="clipboard">
        {published.length === 0 ? <Body muted>No published report cards yet.</Body> : null}
        {published.map((r) => (
          <Row
            key={r.id}
            icon="clipboard"
            title={r.term_name}
            detail={r.overall_grade_letter ? `Overall grade ${r.overall_grade_letter}` : 'View full report card'}
            onPress={() => router.push({ pathname: '/report/[id]', params: { id: String(r.id) } })}
          />
        ))}
      </Card>
    </Grid>
  );
}
