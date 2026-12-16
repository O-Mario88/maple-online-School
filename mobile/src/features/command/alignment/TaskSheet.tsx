/**
 * A content development task in a sheet for Maple's platform admins (docs/curriculum-cbc.md, 7b): where it stands, read
 * from the library item that answers it and that item's academic review, what it asks for, and Cancel with a reason
 * while it is open. The item itself is reviewed on the Library page, like any other Maple-wide item.
 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Badge, Body, ErrorText, Field, Section } from '@/components/ui';
import { Sheet, SheetButton } from '@/components/ui/Sheet';
import { Type } from '@/components/ui/Type';
import { Spacing } from '@/constants/theme';
import { isOpen, MAX_CLOSING_REASON, reasonProblem, STAGE_HINTS, STAGE_LABELS, stageTone, taskLine, taskTitle, type ContentTask } from '@/lib/curriculum/content';
import { useCloseTask } from '@/lib/curriculum/content-queries';

interface TaskSheetProps {
  task: ContentTask;
  onClose: () => void;
}

export function TaskSheet({ task, onClose }: TaskSheetProps) {
  return (
    <Sheet visible title={taskTitle(task)} onClose={onClose}>
      <TaskFacts task={task} />
      {isOpen(task.stage) ? <CancelForm task={task} onDone={onClose} /> : null}
    </Sheet>
  );
}

/** What a task asks for and where it stands. */
function TaskFacts({ task }: { task: ContentTask }) {
  return (
    <View style={styles.stack}>
      <View style={styles.badgeRow}>
        <Badge label={STAGE_LABELS[task.stage]} tone={stageTone(task.stage)} />
      </View>
      <Body>{STAGE_HINTS[task.stage]}</Body>
      <Type role="meta">{taskLine(task)}</Type>
      <Section title="Brief">
        <Body>{task.brief}</Body>
      </Section>
      {task.outcomes.length ? (
        <Section title="Outcomes to cover">
          {task.outcomes.map((o) => (
            <Body key={o.id}>
              {o.code ? `${o.code}  ` : ''}
              {o.description}
            </Body>
          ))}
        </Section>
      ) : null}
      {task.item ? (
        <Section title="Answered with">
          <Body>{task.item.title}</Body>
          {task.review ? (
            <Type role="meta">
              {task.review.decision === 'approved' ? 'Approved' : 'Changes requested'} by {task.review.reviewer_name || 'Maple'}
            </Type>
          ) : null}
          {task.review?.note ? <Body muted>“{task.review.note}”</Body> : null}
        </Section>
      ) : null}
      {task.closing_reason ? (
        <Section title={task.stage === 'declined' ? 'Why it was declined' : 'Why it was cancelled'}>
          <Body>{task.closing_reason}</Body>
          {task.closed_by_name ? <Type role="meta">{task.closed_by_name}</Type> : null}
        </Section>
      ) : null}
    </View>
  );
}

function CancelForm({ task, onDone }: { task: ContentTask; onDone: () => void }) {
  const cancel = useCloseTask('cancel');
  const [reason, setReason] = useState('');
  const problem = reasonProblem(reason);
  return (
    <Section title="No longer needed?" description={`${task.assignee.name} is told, with the reason. The task is kept with who cancelled it.`}>
      <Field label="Reason" value={reason} onChangeText={setReason} multiline maxLength={MAX_CLOSING_REASON} />
      <ErrorText message={cancel.error?.message} />
      <SheetButton
        label="Cancel Task"
        disabled={problem !== null || cancel.isPending}
        busyLabel="Cancelling…"
        onPress={() => cancel.mutateAsync({ id: task.id, reason: reason.trim() }).then(onDone, () => undefined)}
      />
    </Section>
  );
}

const styles = StyleSheet.create({
  stack: { gap: Spacing.two },
  badgeRow: { flexDirection: 'row' },
});
