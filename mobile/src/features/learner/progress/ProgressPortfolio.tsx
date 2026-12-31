/**
 * The Portfolio view of a learner's Progress page (docs/curriculum-cbc.md, 7c; specification §52): their own work to
 * revisit, newest first. Activities of Integration, projects and practicals with what a teacher said, how a practical
 * was seen and the outcomes it evidences, exercises by their best checked try, and graded assignments. Only the
 * learner reads it here.
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Badge, Button, Chip, ChipRow, EmptyState, ErrorText, Loading, Type } from '@/components/ui';
import { CoCurricularRecord } from '@/features/learner/CoCurricularRecord';
import { IconSize, Maple, Radii, Space } from '@/constants/maple';
import {
  entryBadge,
  KIND_ICONS,
  KIND_LABELS,
  outcomeLevel,
  type PortfolioEntry,
  workHref,
} from '@/lib/curriculum/progress';
import { usePortfolio } from '@/lib/curriculum/progress-queries';
import { dayMonthYear } from '@/lib/format/dates';
import { useAssignments, useGrades, useSubmissions } from '@/lib/learning/queries';
import { outcomeText } from '@/lib/curriculum/outcome-text';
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

const SEEN: Readonly<Record<string, string>> = {
  in_person: 'in person',
  live_lesson: 'in a live lesson',
};

const PRIVATE_NOTE = 'Your own work to look back on. Only you see your portfolio here.';

export function ProgressPortfolio() {
  const portfolio = usePortfolio();
  const assignments = useAssignments();
  const submissions = useSubmissions();
  const grades = useGrades();
  const [filter, setFilter] = useState<Filter>('all');

  if (portfolio.isPending) return <Loading label="Loading your portfolio" />;
  if (portfolio.isError) return <ErrorText message={portfolio.error.message} />;

  const graded = studentWork(assignments.data ?? [], submissions.data ?? [], grades.data ?? []).filter(
    (w) => w.state === 'graded',
  );
  const allEntries = portfolio.data.entries;
  const entries = allEntries.filter((e) => filter === 'all' || e.kind === filter);
  const showAssignments = filter === 'all' || filter === 'assignment';
  const empty = entries.length === 0 && (!showAssignments || graded.length === 0);

  const countFor = (key: Filter): number => {
    if (key === 'all') return allEntries.length + graded.length;
    if (key === 'assignment') return graded.length;
    return allEntries.filter((e) => e.kind === key).length;
  };

  return (
    <View style={st.stack}>
      <View style={st.banner}>
        <Icon name="lock" size={IconSize.inline} color={Maple.blue} />
        <Type role="meta" style={st.grow}>
          {PRIVATE_NOTE}
        </Type>
      </View>

      <ChipRow>
        {FILTERS.map((f) => {
          const n = countFor(f.key);
          return (
            <Chip
              key={f.key}
              label={n > 0 ? `${f.label} (${n})` : f.label}
              selected={filter === f.key}
              onPress={() => setFilter(f.key)}
            />
          );
        })}
      </ChipRow>

      {empty ? (
        <EmptyState
          icon="folder"
          title="Nothing here yet"
          body="Work you hand in and exercises you try collect here, with your teachers’ feedback."
        />
      ) : null}

      {filter === 'assignment' ? null : entries.map((e) => <Entry key={`${e.kind}-${e.id}`} entry={e} />)}
      {showAssignments ? graded.map((w) => <Assignment key={`assignment-${w.assessmentId}`} work={w} />) : null}
      {filter === 'all' ? <CoCurricularRecord /> : null}
    </View>
  );
}

function when(e: PortfolioEntry): string {
  const parts = [
    e.handed_in_at ? `${e.kind === 'exercise' ? 'Tried' : 'Handed in'} ${dayMonthYear(e.handed_in_at)}` : '',
  ];
  if (e.assessed_at) {
    parts.push(`Assessed ${dayMonthYear(e.assessed_at)}${e.assessed_by ? ` by ${e.assessed_by}` : ''}`);
  }
  return parts.filter(Boolean).join(' · ');
}

function Entry({ entry: e }: { entry: PortfolioEntry }) {
  const badge = entryBadge(e);
  const icon = KIND_ICONS[e.kind as keyof typeof KIND_ICONS] ?? 'doc';
  return (
    <View style={st.card}>
      <View style={st.head}>
        <View style={st.iconTile}>
          <Icon name={icon} size={IconSize.standard} color={Maple.blue} />
        </View>
        <View style={st.grow}>
          <Type role="cardTitle">{e.title}</Type>
          <Type role="meta">{[KIND_LABELS[e.kind], e.subject_name].filter(Boolean).join(' · ')}</Type>
        </View>
        <Badge
          label={e.best === null ? badge.label : `${badge.label} · ${e.best}%`}
          tone={badge.tone}
        />
      </View>

      {when(e) ? (
        <Type role="meta" tone="muted">
          {when(e)}
        </Type>
      ) : null}

      {e.feedback ? <Quote label="Teacher feedback" text={e.feedback} /> : null}
      {e.reflection ? <Quote label="Your reflection" text={e.reflection} /> : null}

      {e.verification ? (
        <View style={st.verifyPill}>
          <Icon name="check" size={IconSize.inline - 2} color={Maple.successText} />
          <Type role="meta">
            {`Verified ${SEEN[e.verification.method] ?? ''} by ${e.verification.by || 'your teacher'}`.replace('  ', ' ')}
          </Type>
        </View>
      ) : null}

      {e.project ? (
        <View style={st.projectBox}>
          <Type role="label">{e.project.proposal_title || e.project.team}</Type>
          <Type role="meta">
            {[
              e.project.team,
              `${e.project.accepted} of ${e.project.milestones} milestones accepted`,
              e.project.final_submitted_at ? 'Final report handed in' : 'Final report in progress',
            ]
              .filter(Boolean)
              .join(' · ')}
          </Type>
        </View>
      ) : null}

      {e.outcomes.length > 0 ? (
        <View style={st.outcomes}>
          <Type role="meta" tone="muted">
            Learning outcomes this work evidences
          </Type>
          {e.outcomes.map((o) => (
            <View key={o.code + o.description} style={st.outcome}>
              <View style={st.grow}>
                <Type role="meta">{outcomeText(o)}</Type>
              </View>
              {o.level ? (
                <Badge label={outcomeLevel(o.level).label} tone={outcomeLevel(o.level).tone} />
              ) : (
                <Badge label="Practice" />
              )}
            </View>
          ))}
        </View>
      ) : null}

      <View style={st.row}>
        <Button
          label="Open Work"
          variant="secondary"
          size="compact"
          icon="arrowRight"
          onPress={() => router.push(workHref(e.kind, e.subject_key, e.id))}
        />
      </View>
    </View>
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
    <View style={st.card}>
      <View style={st.head}>
        <View style={st.iconTile}>
          <Icon name="edit" size={IconSize.standard} color={Maple.blue} />
        </View>
        <View style={st.grow}>
          <Type role="cardTitle">{w.title}</Type>
          <Type role="meta">Marked Assignment</Type>
        </View>
        <Badge label={`${w.score ?? '—'} / ${w.maxScore}`} tone="good" />
      </View>
      {w.feedback ? <Quote label="Teacher feedback" text={w.feedback} /> : null}
      <View style={st.row}>
        <Button
          label="Open Feedback"
          variant="secondary"
          size="compact"
          icon="arrowRight"
          onPress={() =>
            router.push({ pathname: '/learn/assignments/[id]', params: { id: String(w.assessmentId) } })
          }
        />
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  stack: { gap: Space.md },
  row: { flexDirection: 'row' },
  grow: { flex: 1, minWidth: 0, gap: 2 },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    paddingVertical: Space.xs,
    paddingHorizontal: Space.md,
    borderRadius: Radii.card,
    borderWidth: 1,
    borderColor: Maple.blueLine,
    backgroundColor: Maple.blueSoft,
  },
  card: {
    backgroundColor: Maple.white,
    borderWidth: 1,
    borderColor: Maple.border,
    borderRadius: Radii.panel,
    padding: Space.md,
    gap: Space.sm,
  },
  head: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Space.sm },
  iconTile: {
    width: Space.xxl,
    height: Space.xxl,
    borderRadius: Radii.card,
    backgroundColor: Maple.blueSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quote: {
    gap: 2,
    paddingLeft: Space.sm,
    borderLeftWidth: 3,
    borderLeftColor: Maple.blue,
  },
  verifyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xxs,
    alignSelf: 'flex-start',
    paddingVertical: Space.xxs,
    paddingHorizontal: Space.sm,
    borderRadius: Radii.pill,
    backgroundColor: Maple.successSoft,
  },
  projectBox: {
    padding: Space.sm,
    borderRadius: Radii.card,
    backgroundColor: Maple.surface,
    borderWidth: 1,
    borderColor: Maple.border,
    gap: 2,
  },
  outcomes: {
    gap: Space.xs,
    paddingTop: Space.xs,
    borderTopWidth: 1,
    borderTopColor: Maple.border,
  },
  outcome: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, flexWrap: 'wrap' },
});
