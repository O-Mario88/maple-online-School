/**
 * The Portfolio view of a learner's Progress page (docs/curriculum-cbc.md, 7c; specification §52): their own work to
 * revisit, newest first. Activities of Integration, projects and practicals with what a teacher said and the outcomes it
 * evidences, exercises by their best checked try, and graded assignments. Only the learner reads it here.
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Badge, Body, Button, Card, Chip, ChipRow, EmptyState, ErrorText, Loading, Type } from '@/components/ui';
import { CoCurricularRecord } from '@/features/learner/CoCurricularRecord';
import { Maple, Space } from '@/constants/maple';
import { entryBadge, KIND_ICONS, KIND_LABELS, outcomeLevel, type PortfolioEntry, workHref } from '@/lib/curriculum/progress';
import { usePortfolio } from '@/lib/curriculum/progress-queries';
import { dayMonthYear } from '@/lib/format/dates';
import { useAssignments, useGrades, useSubmissions } from '@/lib/learning/queries';
import { studentWork, type WorkItem } from '@/lib/learning/work';

type Filter = 'all' | 'integration' | 'project' | 'practical' | 'exercise' | 'assignment';

const FILTERS: readonly { key: Filter; label: string }[] = [
  { key: 'all', label: 'All Work' },
  { key: 'integration', label: 'Activities of Integration' },
  { key: 'project', label: 'Projects' },
  { key: 'practical', label: 'Practicals' },
  { key: 'exercise', label: 'Exercises' },
  { key: 'assignment', label: 'Assignments' },
];

/** How a teacher saw a practical carried out (5c). */
const SEEN: Readonly<Record<string, string>> = { in_person: 'in person', live_lesson: 'in a live lesson' };

const PRIVATE_NOTE = 'Your own work to look back on. Only you see your portfolio here.';

export function ProgressPortfolio() {
  const portfolio = usePortfolio();
  const assignments = useAssignments();
  const submissions = useSubmissions();
  const grades = useGrades();
  const [filter, setFilter] = useState<Filter>('all');
  if (portfolio.isPending) return <Loading label="Loading your portfolio" />;
  if (portfolio.isError) return <ErrorText message={portfolio.error.message} />;
  const graded = studentWork(assignments.data ?? [], submissions.data ?? [], grades.data ?? []).filter((w) => w.state === 'graded');
  const entries = portfolio.data.entries.filter((e) => filter === 'all' || e.kind === filter);
  const showAssignments = filter === 'all' || filter === 'assignment';
  const empty = entries.length === 0 && (!showAssignments || graded.length === 0);
  return (
    <>
      <Body muted>{PRIVATE_NOTE}</Body>
      <ChipRow>
        {FILTERS.map((f) => (
          <Chip key={f.key} label={f.label} selected={filter === f.key} onPress={() => setFilter(f.key)} />
        ))}
      </ChipRow>
      {empty ? <EmptyState icon="folder" title="Nothing here yet" body="Work you hand in and exercises you try collect here, with your teachers’ feedback." /> : null}
      {filter === 'assignment' ? null : entries.map((e) => <Entry key={`${e.kind}-${e.id}`} entry={e} />)}
      {showAssignments ? graded.map((w) => <Assignment key={`assignment-${w.assessmentId}`} work={w} />) : null}
      {filter === 'all' ? <CoCurricularRecord /> : null}
    </>
  );
}

function when(e: PortfolioEntry): string {
  const parts = [e.handed_in_at ? `${e.kind === 'exercise' ? 'Tried' : 'Handed in'} ${dayMonthYear(e.handed_in_at)}` : ''];
  if (e.assessed_at) parts.push(`Assessed ${dayMonthYear(e.assessed_at)}${e.assessed_by ? ` by ${e.assessed_by}` : ''}`);
  return parts.filter(Boolean).join(' · ');
}

function Entry({ entry: e }: { entry: PortfolioEntry }) {
  const badge = entryBadge(e);
  const icon = KIND_ICONS[e.kind as keyof typeof KIND_ICONS] ?? 'doc';
  return (
    <Card
      title={e.title}
      subtitle={[KIND_LABELS[e.kind], e.subject_name].filter(Boolean).join(' · ')}
      icon={icon}
      action={<Badge label={e.best === null ? badge.label : `${badge.label} · ${e.best}%`} tone={badge.tone} />}>
      {when(e) ? <Type role="meta" tone="muted">{when(e)}</Type> : null}
      {e.feedback ? <Quote label="Teacher feedback" text={e.feedback} /> : null}
      {e.reflection ? <Quote label="Your reflection" text={e.reflection} /> : null}
      {e.verification ? <Type role="meta">{`Verified ${SEEN[e.verification.method] ?? ''} by ${e.verification.by || 'your teacher'}`.replace('  ', ' ')}</Type> : null}
      {e.project ? (
        <Type role="meta">
          {[e.project.team, e.project.proposal_title, `${e.project.accepted} of ${e.project.milestones} milestones accepted`, e.project.final_submitted_at ? 'Final report handed in' : 'Final report not yet handed in'].filter(Boolean).join(' · ')}
        </Type>
      ) : null}
      {e.outcomes.length > 0 ? (
        <View style={st.outcomes}>
          {e.outcomes.map((o) => (
            <View key={o.code + o.description} style={st.outcome}>
              <View style={st.grow}>
                <Type role="meta">{[o.code, o.description].filter(Boolean).join(' ')}</Type>
              </View>
              {o.level ? <Badge label={outcomeLevel(o.level).label} tone={outcomeLevel(o.level).tone} /> : <Badge label="Practice" />}
            </View>
          ))}
        </View>
      ) : null}
      <View style={st.row}>
        <Button label="Open" variant="secondary" size="compact" onPress={() => router.push(workHref(e.kind, e.subject_key, e.id))} />
      </View>
    </Card>
  );
}

function Quote({ label, text }: { label: string; text: string }) {
  return (
    <View style={st.quote}>
      <Type role="meta" tone="muted">
        {label}
      </Type>
      <Type role="bodySecondary">{text}</Type>
    </View>
  );
}

function Assignment({ work: w }: { work: WorkItem }) {
  return (
    <Card title={w.title} subtitle="Assignment" icon="edit" action={<Badge label={`${w.score ?? '—'} / ${w.maxScore}`} tone="good" />}>
      {w.feedback ? <Quote label="Teacher feedback" text={w.feedback} /> : null}
      <View style={st.row}>
        <Button label="Open" variant="secondary" size="compact" onPress={() => router.push({ pathname: '/learn/assignments/[id]', params: { id: String(w.assessmentId) } })} />
      </View>
    </Card>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row' },
  grow: { flex: 1, minWidth: 0 },
  quote: { gap: 2, paddingLeft: Space.sm, borderLeftWidth: 3, borderLeftColor: Maple.blueLine },
  outcomes: { gap: Space.xxs },
  outcome: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, flexWrap: 'wrap' },
});
