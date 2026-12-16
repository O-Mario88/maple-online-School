/**
 * One topic's kind of resource in a sheet: what its status means, what counts and what waits, and either the reason
 * it was marked not applicable (with a way to make it apply again) or a form to mark it so, for the topic or for every
 * topic of the subject. Nothing here changes a resource; resources are reviewed in the Resources view.
 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Badge, Body, Chip, ChipRow, ErrorText, Field, Section } from '@/components/ui';
import { Sheet, SheetButton } from '@/components/ui/Sheet';
import { Type } from '@/components/ui/Type';
import { Spacing } from '@/constants/theme';
import {
  coverageTone,
  exemptionProblem,
  KIND_LABELS,
  MAX_REASON,
  STATUS_HINTS,
  STATUS_LABELS,
  type CoverageCell,
  type SubjectCoverage,
  type TopicCoverage,
} from '@/lib/curriculum/coverage';
import { dueLabel, isOpen, STAGE_HINTS, STAGE_LABELS, stageTone, whoFills } from '@/lib/curriculum/content';
import { useContentQueue, useContentTasks } from '@/lib/curriculum/content-queries';

import { AssignTaskForm } from './AssignTaskForm';
import { useExemptions } from './coverage-api';

interface CoverageCellSheetProps {
  matrix: SubjectCoverage;
  topic: TopicCoverage;
  cell: CoverageCell;
  onClose: () => void;
}

export function CoverageCellSheet({ matrix, topic, cell, onClose }: CoverageCellSheetProps) {
  const changes = useExemptions(matrix.class.id, matrix.subject.id);
  const counts = [`${cell.counted} counted`, `${cell.pending} waiting for review, to update or in draft`].join(' · ');
  return (
    <Sheet visible title={`${KIND_LABELS[cell.kind]} · ${topic.name}`} onClose={onClose}>
      <View style={styles.head}>
        <Badge label={STATUS_LABELS[cell.status]} tone={coverageTone(cell.status)} />
        <Body>{STATUS_HINTS[cell.status]}</Body>
        {cell.exemption ? null : <Type role="meta">{counts}</Type>}
      </View>
      {cell.exemption ? (
        <Section title="Why it doesn't apply" description={cell.exemption.whole_subject ? `For every topic of ${matrix.subject.name} in ${matrix.class.name}.` : 'For this topic only.'}>
          <Body>{cell.exemption.reason}</Body>
          <ErrorText message={changes.restore.error?.message} />
          <SheetButton
            label="Make It Apply Again"
            busyLabel="Saving…"
            onPress={() => changes.restore.mutateAsync(cell.exemption?.id ?? 0).then(onClose, () => undefined)}
          />
        </Section>
      ) : (
        <>
          {cell.status === 'missing' || cell.status === 'under_review' || cell.status === 'requires_update' ? (
            <Body muted>Resources are mapped and reviewed in the Resources view; a review shows here as soon as it is saved.</Body>
          ) : null}
          <CellDevelopment matrix={matrix} topic={topic} cell={cell} onDone={onClose} />
          <ExemptForm matrix={matrix} topic={topic} cell={cell} changes={changes} onDone={onClose} />
        </>
      )}
    </Sheet>
  );
}

const GAP_STATUSES: readonly CoverageCell['status'][] = ['missing', 'partial', 'requires_update'];

interface CellDevelopmentProps {
  matrix: SubjectCoverage;
  topic: TopicCoverage;
  cell: CoverageCell;
  onDone: () => void;
}

/**
 * The kind's open task wherever it stands (7b), else, for a gap, a form to ask a teacher to fill it; kinds no teacher
 * is asked for say who fills them.
 */
function CellDevelopment({ matrix, topic, cell, onDone }: CellDevelopmentProps) {
  const isGap = GAP_STATUSES.includes(cell.status);
  const tasks = useContentTasks(matrix.class.id);
  const queue = useContentQueue(isGap ? matrix.class.id : null);
  const task = tasks.data?.find((t) => t.topic.id === topic.id && t.kind === cell.kind && isOpen(t.stage));
  if (tasks.isError || queue.isError) return <ErrorText message={tasks.error?.message ?? queue.error?.message} />;
  if (task) {
    return (
      <Section title="Content development" description="A teacher was asked for this. The task is followed in the Development view.">
        <View style={styles.head}>
          <Badge label={STAGE_LABELS[task.stage]} tone={stageTone(task.stage)} />
          <Body>{STAGE_HINTS[task.stage]}</Body>
          <Type role="meta">
            {task.assignee.name} · {dueLabel(task.due_on)}
            {task.item ? ` · ${task.item.title}` : ''}
          </Type>
        </View>
      </Section>
    );
  }
  const gap = isGap && tasks.data ? queue.data?.subjects.find((s) => s.id === matrix.subject.id)?.gaps.find((g) => g.topic_id === topic.id && g.kind === cell.kind) : undefined;
  if (!gap) return null;
  if (!gap.assignable) {
    return (
      <Section title="Content development">
        <Body muted>No teacher is asked for {KIND_LABELS[cell.kind].toLowerCase()}: they are {whoFills(cell.kind)}.</Body>
      </Section>
    );
  }
  return <AssignTaskForm classId={matrix.class.id} subjectId={matrix.subject.id} subjectName={matrix.subject.name} gap={gap} onDone={onDone} />;
}

interface ExemptFormProps {
  matrix: SubjectCoverage;
  topic: TopicCoverage;
  cell: CoverageCell;
  changes: ReturnType<typeof useExemptions>;
  onDone: () => void;
}

function ExemptForm({ matrix, topic, cell, changes, onDone }: ExemptFormProps) {
  const [whole, setWhole] = useState(false);
  const [reason, setReason] = useState('');
  const problem = exemptionProblem(reason);
  const save = () =>
    changes.exempt
      .mutateAsync({
        class_level_id: matrix.class.id,
        subject_id: matrix.subject.id,
        ...(whole ? {} : { topic_id: topic.id }),
        kind: cell.kind,
        reason: reason.trim(),
      })
      .then(onDone, () => undefined);
  return (
    <Section title="Doesn't apply here?" description="A kind marked not applicable is never reported missing. Say why, so the next reviewer can check it.">
      <ChipRow>
        <Chip label="This topic only" selected={!whole} onPress={() => setWhole(false)} />
        <Chip label={`Every topic of ${matrix.subject.name}`} selected={whole} onPress={() => setWhole(true)} />
      </ChipRow>
      <Field
        label="Reason"
        hint="For example: the syllabus sets no practical for this topic."
        value={reason}
        onChangeText={setReason}
        multiline
        maxLength={MAX_REASON}
      />
      <ErrorText message={changes.exempt.error?.message} />
      <SheetButton label="Mark Not Applicable" primary disabled={problem !== null} busyLabel="Saving…" onPress={save} />
    </Section>
  );
}

const styles = StyleSheet.create({
  head: { gap: Spacing.two, alignItems: 'flex-start' },
});
