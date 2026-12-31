/**
 * The Overview of a learner's Progress page (docs/curriculum-cbc.md, 7c; specification §50): the four measures across
 * their subjects, what is still to hand in, what to work on next and why, each subject at a glance with its topics and
 * its page, teachers' latest feedback, then their marks and published report cards.
 */
import { type Href, router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Badge, Body, Button, Card, Grid, Row, Tap, Type } from '@/components/ui';
import { IconSize, Maple, Radii, Space } from '@/constants/maple';
import { levelLabel } from '@/features/learner/subjects/subject-library';
import { subjectLook, ToneTile } from '@/features/learner/subjects/SubjectParts';
import {
  KIND_LABELS,
  type LearnerProgress,
  REASON_LABELS,
  type Recommendation,
  STAGE_LABELS,
  sumMeasures,
  toDoLine,
  topicHref,
  workHref,
} from '@/lib/curriculum/progress';
import { dayMonthYear, dueLabel } from '@/lib/format/dates';
import { useAssignments, useGrades, useSubmissions } from '@/lib/learning/queries';
import { studentWork } from '@/lib/learning/work';
import { mySubjects, termAverage } from '@/lib/reports/marks';
import { outcomeText } from '@/lib/curriculum/outcome-text';
import { useMySubjectMarks, useReports } from '@/lib/reports/queries';

import { MeasureTiles } from './MeasureTiles';

const MEASURES_NOTE =
  'Maple keeps these four measures apart. Opening a book, watching a lesson or practising never counts as competency: only a teacher’s assessment of your work does.';

interface ProgressOverviewProps {
  progress: LearnerProgress;
  /** When embedded inside My Plan, omit sections already covered by My Plan tabs. */
  embedded?: boolean;
  onInspectSubject?: (subjectKey: string) => void;
  onViewAllSubjects?: () => void;
}

export function ProgressOverview({
  progress,
  embedded = false,
  onInspectSubject,
  onViewAllSubjects,
}: ProgressOverviewProps) {
  return (
    <View style={st.stack}>
      <View style={st.panel}>
        <View style={st.panelHead}>
          <View style={st.grow}>
            <Type role="sectionTitle">Across Your Subjects</Type>
            <Type role="bodySecondary">Four separate measures across your subjects.</Type>
          </View>
        </View>
        <MeasureTiles measures={sumMeasures(progress.subjects)} about />
        <View style={st.integrityNote}>
          <Icon name="info" size={IconSize.inline} color={Maple.blue} />
          <Type role="meta" style={st.grow}>
            {MEASURES_NOTE}
          </Type>
        </View>
      </View>

      {/* Actionable 2-Column Workspace: To Do & What To Work On Next */}
      <Grid min={340}>
        <ToDo progress={progress} />
        <NextSteps recommendations={progress.recommendations} />
      </Grid>

      {/* Subject Snapshot Strip (omitted when embedded inside My Plan to prevent duplication) */}
      {!embedded && progress.subjects.length > 0 ? (
        <View style={st.panel}>
          <View style={st.panelHead}>
            <View style={st.grow}>
              <Type role="sectionTitle">Subjects at a Glance</Type>
              <Type role="bodySecondary">Open any subject to inspect topic outcomes or study its resources.</Type>
            </View>
            <Button
              label="All Subjects"
              variant="secondary"
              size="compact"
              onPress={() =>
                onViewAllSubjects
                  ? onViewAllSubjects()
                  : router.setParams({ view: 'subjects', subject: undefined })
              }
            />
          </View>
          <Grid min={280}>
            {progress.subjects.map((s) => {
              const look = subjectLook(s.subject.name);
              const assessed =
                s.outcomes.demonstrating + s.outcomes.developing + s.outcomes.further_practice;
              return (
                <View key={s.subject.key} style={st.subCard}>
                  <View style={st.subTop}>
                    <ToneTile icon={look.icon} tone={look.tone} size={36} />
                    <View style={st.grow}>
                      <Type role="cardTitle" lines={1}>
                        {s.subject.name}
                      </Type>
                      <Type role="meta" lines={1}>
                        {[levelLabel(s.subject.level.name), s.curriculum].filter(Boolean).join(' · ')}
                      </Type>
                    </View>
                    <Badge
                      label={
                        s.outcomes.of > 0
                          ? `${s.outcomes.demonstrating}/${s.outcomes.of} demonstrating`
                          : `${s.coverage.done}/${s.coverage.of} covered`
                      }
                      tone={s.outcomes.demonstrating > 0 ? 'good' : 'info'}
                    />
                  </View>
                  <View style={st.subMetaRow}>
                    <Type role="meta">{`Coverage: ${s.coverage.done}/${s.coverage.of}`}</Type>
                    <Type role="meta">{`Activities: ${s.activities.done}/${s.activities.of}`}</Type>
                    <Type role="meta">{`Assessed: ${assessed}/${s.outcomes.of}`}</Type>
                  </View>
                  <View style={st.subActions}>
                    <Button
                      label="Outcomes"
                      variant="secondary"
                      size="compact"
                      onPress={() =>
                        onInspectSubject
                          ? onInspectSubject(s.subject.key)
                          : router.setParams({ view: 'subjects', subject: s.subject.key })
                      }
                    />
                    <Button
                      label="Subject Hub"
                      size="compact"
                      icon="arrowRight"
                      onPress={() =>
                        router.push({
                          pathname: '/learn/subjects/[key]',
                          params: { key: s.subject.key },
                        })
                      }
                    />
                  </View>
                </View>
              );
            })}
          </Grid>
        </View>
      ) : null}

      {/* Latest Teacher Feedback */}
      <Feedback progress={progress} />

      {/* Subject Marks & Published Report Cards */}
      <MarksAndReports />
    </View>
  );
}

function ToDo({ progress }: { progress: LearnerProgress }) {
  const assignments = useAssignments();
  const submissions = useSubmissions();
  const grades = useGrades();
  const now = new Date();
  const pending = studentWork(assignments.data ?? [], submissions.data ?? [], grades.data ?? []).filter(
    (w) => w.state === 'todo',
  );
  const empty = progress.to_do.length === 0 && pending.length === 0;
  return (
    <Card title="To Do" subtitle="Activities and assignments still to hand in" icon="clipboard">
      {empty ? <Body muted>You are all caught up.</Body> : null}
      {progress.to_do.map((t) => (
        <Row
          key={`activity-${t.activity_id}`}
          icon={t.state === 'returned' ? 'alert' : 'bulb'}
          title={t.title}
          detail={[KIND_LABELS[t.kind] ?? 'Activity', t.subject_name, toDoLine(t, now)].filter(Boolean).join(' · ')}
          badge={
            <Badge
              label={t.state === 'returned' ? 'Returned' : t.state === 'in_progress' ? 'In progress' : 'To start'}
              tone={t.state === 'returned' ? 'warning' : 'info'}
            />
          }
          onPress={() => router.push(workHref(t.kind, t.subject_key, t.activity_id))}
        />
      ))}
      {pending.map((w) => (
        <Row
          key={`assignment-${w.assessmentId}`}
          icon="edit"
          title={w.title}
          detail={['Assignment', dueLabel(w.dueAt, now)].filter(Boolean).join(' · ')}
          badge={<Badge label="Assignment" tone="warning" />}
          onPress={() => router.push({ pathname: '/learn/assignments/[id]', params: { id: String(w.assessmentId) } })}
        />
      ))}
    </Card>
  );
}

const REASON_BADGE: Readonly<Record<Recommendation['reason'], string>> = { study_set: 'Set', further_practice: 'Practice', practice_gap: 'Gap', developing: 'Developing', marked_below: 'Practice', go_further: 'Go further' };
const CALM: readonly Recommendation['reason'][] = ['developing', 'study_set', 'go_further'];

function open(r: Recommendation) {
  if (r.study) router.push((r.study.link || '/learn/plan') as Href);
  else if (r.exercise) router.push(workHref('exercise', r.subject_key, r.exercise.id));
  else if (r.activity) router.push(workHref(r.activity.kind ?? 'integration', r.subject_key, r.activity.id));
  else router.push(topicHref(r.subject_key, r.topic_id));
}

function nextStep(r: Recommendation): string {
  if (r.study) return r.study.title;
  if (r.exercise) return `Practise: ${r.exercise.title}`;
  if (r.activity) return `Try: ${r.activity.title}`;
  return `Revisit ${r.topic_name}`;
}

function NextSteps({ recommendations }: { recommendations: Recommendation[] }) {
  return (
    <Card title="What To Work On Next" subtitle="From your teachers’ assessments and your practice" icon="target">
      {recommendations.length === 0 ? (
        <Body muted>Nothing flagged yet. Outcomes appear here once a teacher assesses your work or your practice shows a gap.</Body>
      ) : null}
      {recommendations.map((r) => (
        <Row
          key={`${r.subject_key}-${r.outcome?.id ?? `topic-${r.topic_id}`}`}
          icon="target"
          title={r.outcome ? outcomeText(r.outcome) : r.topic_name}
          detail={[REASON_LABELS[r.reason], r.subject_name, nextStep(r)].join(' · ')}
          badge={
            <Badge
              label={REASON_BADGE[r.reason]}
              tone={CALM.includes(r.reason) ? 'info' : 'warning'}
            />
          }
          onPress={() => open(r)}
        />
      ))}
    </Card>
  );
}

function Feedback({ progress }: { progress: LearnerProgress }) {
  if (progress.feedback.length === 0) return null;
  return (
    <View style={st.panel}>
      <View style={st.panelHead}>
        <View style={st.grow}>
          <Type role="sectionTitle">Latest Teacher Feedback</Type>
          <Type role="bodySecondary">Guidance written on your assessed Activities of Integration, practicals and projects.</Type>
        </View>
      </View>
      <View style={st.feedbackList}>
        {progress.feedback.map((f, i) => (
          <Tap
            key={`${f.activity_id}-${f.stage}-${i}`}
            role="link"
            onPress={() => router.push(workHref(f.kind, f.subject_key, f.activity_id))}
            style={st.feedbackCard}
            hoverStyle={st.hoverSoft}>
            <View style={st.feedbackTop}>
              <View style={st.grow}>
                <Type role="cardTitle">{f.title}</Type>
                <Type role="meta">
                  {[f.subject_name, f.by, f.at ? dayMonthYear(f.at) : ''].filter(Boolean).join(' · ')}
                </Type>
              </View>
              <Badge label={STAGE_LABELS[f.stage] ?? 'Feedback'} tone="info" />
            </View>
            <View style={st.quoteBar}>
              <Type role="bodySecondary">{`“${f.feedback}”`}</Type>
            </View>
          </Tap>
        ))}
      </View>
    </View>
  );
}

function MarksAndReports() {
  const marks = useMySubjectMarks();
  const reports = useReports();
  const subjects = mySubjects(marks.data ?? []);
  const avg = termAverage(marks.data ?? []);
  const published = (reports.data ?? []).filter((r) => r.is_published);
  if (subjects.length === 0 && published.length === 0) return null;
  return (
    <Grid min={340}>
      {subjects.length > 0 ? (
        <Card
          key="marks"
          title="Subject Marks"
          subtitle={avg != null ? `Term average ${avg}%` : 'Marks your teachers released this term'}
          icon="chart">
          {subjects.map((s, idx) => (
            <Row
              key={`${s.subject}-${idx}`}
              icon="book"
              title={s.subject}
              detail={s.grade ? `Grade ${s.grade}` : 'Current term'}
              badge={<Badge label={`${Math.round(s.score)}%`} tone={s.score >= 70 ? 'good' : 'info'} />}
            />
          ))}
        </Card>
      ) : null}
      {published.length > 0 ? (
        <Card key="reports" title="Report Cards" subtitle="Published by your school" icon="clipboard">
          {published.map((r, idx) => (
            <Row
              key={`report-${r.id}-${idx}`}
              icon="clipboard"
              title={r.term_name}
              detail={r.overall_grade_letter ? `Overall grade ${r.overall_grade_letter}` : 'View full report card'}
              onPress={() => router.push({ pathname: '/report/[id]', params: { id: String(r.id) } })}
            />
          ))}
        </Card>
      ) : null}
    </Grid>
  );
}

const st = StyleSheet.create({
  stack: { gap: Space.md },
  grow: { flex: 1, minWidth: 0, gap: 2 },
  panel: {
    backgroundColor: Maple.white,
    borderWidth: 1,
    borderColor: Maple.border,
    borderRadius: Radii.panel,
    padding: Space.md,
    gap: Space.sm,
  },
  panelHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: Space.sm,
  },
  integrityNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    paddingVertical: Space.xs,
    paddingHorizontal: Space.sm,
    borderRadius: Radii.controlLarge,
    backgroundColor: Maple.blueSoft,
  },
  subCard: {
    flexGrow: 1,
    backgroundColor: Maple.surface,
    borderWidth: 1,
    borderColor: Maple.border,
    borderRadius: Radii.card,
    padding: Space.sm,
    gap: Space.sm,
  },
  subTop: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  subMetaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm },
  subActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: Space.xs,
    paddingTop: Space.xs,
    borderTopWidth: 1,
    borderTopColor: Maple.border,
  },
  feedbackList: { gap: Space.sm },
  feedbackCard: {
    padding: Space.md,
    borderRadius: Radii.card,
    borderWidth: 1,
    borderColor: Maple.border,
    backgroundColor: Maple.surface,
    gap: Space.xs,
  },
  feedbackTop: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  quoteBar: {
    paddingLeft: Space.sm,
    borderLeftWidth: 3,
    borderLeftColor: Maple.blue,
  },
  hoverSoft: { backgroundColor: Maple.blueSoft },
});
