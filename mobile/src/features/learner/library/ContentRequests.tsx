/**
 * A teacher's Content Requests on the Library page (docs/curriculum-cbc.md, 7b; specification §58): what Maple's
 * academic team asked them to write, where each stands, and Start, which opens Add to the Library placed on the task's
 * topic and outcomes for every Maple learner. An item they already added can be sent instead, and a task they cannot
 * take on is declined with a reason. Whatever they send waits for Maple's academic review before any learner sees it.
 */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Badge } from '@/components/ui';
import { FORM, FormCard, FormMessage, OutlineButton, PrimaryButton, TextArea } from '@/features/shared/DesignForm';
import { isOpen, MAX_CLOSING_REASON, myTaskLine, openTasksFirst, reasonProblem, STAGE_HINTS, STAGE_LABELS, stageTone, taskTitle, type ContentTask } from '@/lib/curriculum/content';
import { useAnswerTask, useCloseTask, useContentTasks } from '@/lib/curriculum/content-queries';

interface ContentRequestsProps {
  /** Opens Add to the Library for the task. */
  onStart: (task: ContentTask) => void;
}

export function ContentRequests({ onStart }: ContentRequestsProps) {
  const tasks = useContentTasks(null);
  if (tasks.isError) {
    return (
      <FormCard title="Content Requests">
        <FormMessage text={tasks.error.message} />
      </FormCard>
    );
  }
  const list = openTasksFirst(tasks.data ?? []);
  if (list.length === 0) return null;
  return (
    <FormCard title="Content Requests">
      <Text style={styles.muted}>
        Maple’s academic team asked you to fill these gaps in what Maple offers every learner. What you send is reviewed before any learner sees
        it.
      </Text>
      {list.map((t, i) => (
        <View key={t.id}>
          {i > 0 ? <View style={styles.rule} /> : null}
          <Request task={t} onStart={() => onStart(t)} />
        </View>
      ))}
    </FormCard>
  );
}

function Request({ task, onStart }: { task: ContentTask; onStart: () => void }) {
  const answer = useAnswerTask();
  const decline = useCloseTask('decline');
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const open = isOpen(task.stage);
  const unanswered = task.stage === 'assigned' && task.item === null;

  const send = (item: string) => answer.mutateAsync({ id: task.id, item }).catch(() => undefined);
  const sendDecline = async () => {
    const message = reasonProblem(reason);
    setProblem(message);
    if (message) return;
    await decline.mutateAsync({ id: task.id, reason: reason.trim() }).catch(() => undefined);
  };

  return (
    <View style={styles.request}>
      <View style={styles.head}>
        <Text style={styles.title}>{taskTitle(task)}</Text>
        <Badge label={STAGE_LABELS[task.stage]} tone={stageTone(task.stage)} />
      </View>
      <Text style={styles.muted}>{myTaskLine(task)}</Text>
      <Text style={styles.body}>{task.brief}</Text>
      {task.outcomes.length ? <Text style={styles.muted}>Outcomes to cover: {task.outcomes.map((o) => o.description).join('; ')}</Text> : null}
      <Text style={styles.muted}>{STAGE_HINTS[task.stage]}</Text>
      {task.item ? <Text style={styles.muted}>Sent: {task.item.title}</Text> : null}
      {task.review?.note ? <Text style={styles.note}>“{task.review.note}” ({task.review.reviewer_name})</Text> : null}
      {task.closing_reason ? <Text style={styles.note}>{task.closing_reason}</Text> : null}
      {task.stage === 'changes_requested' ? <Text style={styles.muted}>Revise the item under Your Submissions; it returns for review.</Text> : null}
      {unanswered && !declining ? <PrimaryButton label="Start" onPress={onStart} /> : null}
      {unanswered && !declining ? (
        <View style={styles.actions}>
          {task.candidates.map((c) => (
            <OutlineButton key={c.id} label={`Send “${c.title}”`} accessibilityLabel={`Send ${c.title} for this request`} onPress={() => send(c.id)} />
          ))}
          <OutlineButton label="Decline" onPress={() => setDeclining(true)} />
        </View>
      ) : null}
      {declining && open ? (
        <View style={styles.request}>
          <TextArea label="Why you are declining" value={reason} onChangeText={setReason} maxLength={MAX_CLOSING_REASON} hint="Maple’s academic team reads this." />
          <PrimaryButton label="Decline Request" busy={decline.isPending} onPress={sendDecline} />
          <View style={styles.actions}>
            <OutlineButton label="Keep It" onPress={() => setDeclining(false)} />
          </View>
        </View>
      ) : null}
      <FormMessage text={problem ?? answer.error?.message ?? decline.error?.message} />
    </View>
  );
}

const styles = StyleSheet.create({
  request: { gap: 6, paddingVertical: 10 },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { flexShrink: 1, flexBasis: 200, minWidth: 200, flexGrow: 1, fontSize: 14.5, fontWeight: '700', color: FORM.ink },
  body: { fontSize: 13.5, lineHeight: 20, color: FORM.ink },
  muted: { fontSize: 12.5, lineHeight: 18, color: FORM.body },
  note: { fontSize: 13, lineHeight: 19, fontStyle: 'italic', color: FORM.ink },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  rule: { borderTopWidth: 1, borderTopColor: FORM.line },
});
