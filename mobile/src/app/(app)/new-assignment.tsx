import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';

import { Body, Button, Card, Chip, ChipRow, ErrorText, Field, Screen } from '@/components/ui';
import { useTheme } from '@/hooks/use-theme';
import { dueInDays, parseDueDay, whenLabel } from '@/lib/format/dates';
import { useCreateAssignment } from '@/lib/learning/queries';

/** The due-date choices most teachers want, one tap each. */
const QUICK_DUE = [
  { key: 'tomorrow', label: 'Tomorrow', days: 1 },
  { key: 'three', label: 'In 3 days', days: 3 },
  { key: 'week', label: 'In a week', days: 7 },
] as const;
type DueChoice = (typeof QUICK_DUE)[number]['key'] | 'day' | 'none';

/** A teacher sets new work for their class. */
export default function NewAssignmentScreen() {
  const theme = useTheme();
  const create = useCreateAssignment();
  const [title, setTitle] = useState('');
  const [instructions, setInstructions] = useState('');
  const [maxScore, setMaxScore] = useState('100');
  const [publish, setPublish] = useState(true);
  const [due, setDue] = useState<DueChoice>('week');
  const [dueText, setDueText] = useState('');

  const score = Number(maxScore);
  const scoreOk = maxScore.trim() !== '' && Number.isFinite(score) && score > 0 && score <= 999;
  const quick = QUICK_DUE.find((q) => q.key === due);
  const typed = due === 'day' ? parseDueDay(dueText) : null;
  const dueAt = quick ? dueInDays(quick.days) : typed && 'iso' in typed ? typed.iso : null;
  const dueOk = due !== 'day' || (typed !== null && 'iso' in typed);
  const canSave = title.trim() !== '' && instructions.trim() !== '' && scoreOk && dueOk;

  async function handleSave() {
    const saved = await create.submit({
      title: title.trim(),
      instructions: instructions.trim(),
      type: 'assignment',
      max_score: String(score),
      is_published: publish,
      ...(dueAt ? { due_at: dueAt } : {}),
    });
    if (saved.status === 'done') router.back();
  }

  return (
    <Screen back title="New assignment">
      <Card>
        <Field label="Title" value={title} onChangeText={setTitle} maxLength={255} placeholder="e.g. Fractions homework" />
        <Field
          label="Instructions"
          value={instructions}
          onChangeText={setInstructions}
          multiline
          placeholder="What should students do?"
        />
        <Field label="Out of (marks)" value={maxScore} onChangeText={setMaxScore} keyboardType="numeric" />
        {!scoreOk ? <ErrorText message="Marks must be a number from 1 to 999." /> : null}
        <View style={styles.due}>
          <Text style={[styles.toggleLabel, { color: theme.text }]}>Due</Text>
          <ChipRow>
            {QUICK_DUE.map((q) => (
              <Chip key={q.key} label={q.label} selected={due === q.key} onPress={() => setDue(q.key)} />
            ))}
            <Chip label="Choose a day" selected={due === 'day'} onPress={() => setDue('day')} />
            <Chip label="No due date" selected={due === 'none'} onPress={() => setDue('none')} />
          </ChipRow>
          {due === 'day' ? <Field label="Due day (DD/MM/YYYY)" value={dueText} onChangeText={setDueText} placeholder="14/11/2026" keyboardType="numbers-and-punctuation" /> : null}
          {due === 'day' && dueText.trim() !== '' && typed && 'error' in typed ? <ErrorText message={typed.error} /> : null}
          <Body muted>{dueAt ? `Due ${whenLabel(dueAt)}, school time.` : due === 'none' ? 'Open-ended: no due date.' : 'Type the day it is due.'}</Body>
        </View>
        <View style={styles.toggle}>
          <View style={styles.toggleText}>
            <Text style={[styles.toggleLabel, { color: theme.text }]}>Publish now</Text>
            <Body muted>{publish ? 'Students can see it straight away.' : 'Saved as a draft. Students can’t see it yet.'}</Body>
          </View>
          <Switch
            value={publish}
            onValueChange={setPublish}
            trackColor={{ true: theme.accent, false: theme.border }}
            accessibilityLabel="Publish now"
          />
        </View>
        <ErrorText message={create.error?.message} />
        <Button
          label={publish ? 'Publish assignment' : 'Save draft'}
          busyLabel="Saving…"
          onPress={handleSave}
          disabled={!canSave}
          busy={create.busy}
        />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56 },
  due: { gap: 8 },
  toggleText: { flex: 1, gap: 2 },
  toggleLabel: { fontSize: 15, fontWeight: '600' },
});
