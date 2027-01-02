/**
 * One of Maple's exercises in the curriculum review: a person reads its questions and confirms which learning outcome the
 * exercise, and any question that differs, teaches. No question and no score changes; learners' past tries are then read
 * by what was confirmed.
 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Badge, Body, ErrorText, Loading, Section, Tap, Type } from '@/components/ui';
import { Sheet, SheetButton } from '@/components/ui/Sheet';
import { ControlHeight, IconSize, Maple, Radii } from '@/constants/maple';
import { Spacing } from '@/constants/theme';
import { SelectBox } from '@/features/teacher/marking/marking-parts';
import { statusTone, STATUS_LABELS } from '@/lib/curriculum/alignment';
import { answerLine, choiceOf, confirmedLine, outcomeDraft, outcomeOf, outcomesInput, questionChoices, withOwn, type ReviewedExercise } from '@/lib/curriculum/exercise-outcomes';
import { toast } from '@/lib/toast';

import { useConfirmOutcomes, useOutcomes, useReviewedExercise } from './alignment-api';

export function ExerciseSheet({ id, onClose }: { id: number; onClose: () => void }) {
  const exercise = useReviewedExercise(id);
  return (
    <Sheet visible title={exercise.data?.title ?? 'Curriculum review'} onClose={onClose}>
      {exercise.isPending ? <Loading label="Loading the exercise" /> : null}
      {exercise.isError ? <ErrorText message={exercise.error.message} /> : null}
      {exercise.data ? <Confirm key={exercise.data.outcomes_checked_at ?? 'new'} exercise={exercise.data} onDone={onClose} /> : null}
    </Sheet>
  );
}

function Confirm({ exercise, onDone }: { exercise: ReviewedExercise; onDone: () => void }) {
  const outcomes = useOutcomes(exercise.topic_id);
  const confirm = useConfirmOutcomes(exercise.id);
  const [draft, setDraft] = useState(() => outcomeDraft(exercise));
  const status = exercise.outcomes_checked_at ? 'aligned' : 'unverified';
  const list = outcomes.data ?? [];
  const body = outcomesInput(exercise, draft);
  const save = async () => {
    if (!body) return;
    try {
      await confirm.mutateAsync(body);
      toast('Confirmed. Learners’ results now show these skills.');
      onDone();
    } catch {
      // The API's reason shows above the button.
    }
  };
  return (
    <View style={styles.body}>
      <View style={styles.head}>
        <Badge label={STATUS_LABELS[status]} tone={statusTone(status)} />
        <Type role="meta">{[exercise.class_name, exercise.subject_name, exercise.topic_name].join(' · ')}</Type>
        <Type role="meta">{confirmedLine(exercise)}</Type>
      </View>
      {outcomes.isPending ? <Loading label="Loading the topic’s outcomes" /> : null}
      {outcomes.isError ? <ErrorText message={outcomes.error.message} /> : null}
      {outcomes.data && list.length === 0 ? <Body muted>{`${exercise.topic_name} has no learning outcomes in Maple yet. They come first; then this exercise can be confirmed.`}</Body> : null}
      {list.length > 0 ? (
        <>
          <Section title="What the exercise teaches" description="Read the questions, then choose the outcome most of them practise.">
            <View style={styles.choices} accessibilityRole="radiogroup" accessibilityLabel="What the exercise teaches">
              {list.map((o) => (
                <Tap key={o.id} role="radio" checked={draft.outcome === o.id} label={o.description} onPress={() => setDraft((d) => withOwn(d, o.id))} style={[styles.choice, draft.outcome === o.id && styles.chosen]}>
                  <View style={styles.words}>
                    <Body>{o.description}</Body>
                  </View>
                  {draft.outcome === o.id ? <Icon name="tick" size={IconSize.standard} color={Maple.blue} /> : null}
                </Tap>
              ))}
            </View>
          </Section>
          <Section title="Question by question" description="Change only a question that teaches something else.">
            {exercise.questions.map((q, i) => (
              <View key={q.id} style={styles.question}>
                <Type role="label">{`${i + 1}. ${q.prompt}`}</Type>
                {q.stimulus ? <Type role="meta">{q.stimulus}</Type> : null}
                <Type role="meta">{`Answer: ${answerLine(q)}`}</Type>
                <SelectBox
                  label={`What question ${i + 1} teaches`}
                  value={choiceOf(draft.questions[q.id] ?? null)}
                  options={questionChoices(list, draft.outcome)}
                  onChange={(key) => setDraft((d) => ({ ...d, questions: { ...d.questions, [q.id]: outcomeOf(key) } }))}
                />
              </View>
            ))}
          </Section>
          <Body muted>No question and no score changes. Learners’ past tries are read by what you confirm.</Body>
          <ErrorText message={confirm.error?.message} />
          <SheetButton label="I have read them. Confirm" primary disabled={!body} onPress={save} busyLabel="Confirming…" />
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: Spacing.four },
  head: { gap: Spacing.two, alignItems: 'flex-start' },
  choices: { gap: Spacing.two },
  choice: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: ControlHeight.touch, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.control },
  chosen: { backgroundColor: Maple.blueSelected, borderColor: Maple.blue },
  words: { flex: 1 },
  question: { gap: Spacing.two, padding: Spacing.three, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.control },
});
