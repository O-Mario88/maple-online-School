/**
 * An exercise's questions in Create Assignment (docs/curriculum-cbc.md phase 5d): each has a type, the question,
 * optional data or a passage to work from, its marks and an explanation learners read after they try. What else it
 * needs depends on how it is marked: the options and the right one, the answers a short answer accepts, a
 * calculation's answer, the pairs to match, or the model answer a learner compares a written answer with.
 */
import { StyleSheet, View } from 'react-native';

import { Body, Button, Chip, Field, IconButton, Type } from '@/components/ui';
import { Maple, Radii } from '@/constants/maple';
import { Spacing } from '@/constants/theme';
import { SelectBox } from '@/features/teacher/marking/marking-parts';
import { choiceOf, outcomeOf, questionChoices } from '@/lib/curriculum/exercise-outcomes';

import {
  emptyQuestion,
  isAutoMarked,
  MAX_ACCEPTED,
  MAX_OPTIONS,
  MAX_PAIRS,
  MAX_QUESTIONS,
  QUESTION_LABELS,
  QUESTION_TYPES,
  questionBalance,
  retyped,
  STYLE_HINTS,
  STYLE_LABELS,
  STYLES,
  type PairForm,
  type QuestionForm,
} from './exercise-form';
import { Pick, TextList } from './FormParts';

const LETTERS = 'ABCDEF';

interface Teaches {
  /** The topic's outcomes, and the one the exercise practises. */
  outcomes: readonly { id: number; description: string }[];
  own: number | null;
}

interface QuestionListProps extends Teaches {
  questions: readonly QuestionForm[];
  onChange: (questions: QuestionForm[]) => void;
}

export function QuestionList({ questions, outcomes, own, onChange }: QuestionListProps) {
  const change = (i: number, q: QuestionForm) => onChange(questions.map((x, j) => (j === i ? q : x)));
  const move = (i: number, by: number) => {
    const next = [...questions];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    onChange(next);
  };
  const balance = questionBalance(questions);
  return (
    <View style={styles.list}>
      {questions.length === 0 ? <Body muted>Add the questions learners answer. Publishing needs at least one.</Body> : null}
      {balance ? (
        <View style={styles.balance}>
          <Type role="label">{`Balance: ${balance.line}`}</Type>
          <Type role="meta">{balance.advice ?? 'Learners practise the skill and use it in real-life situations.'}</Type>
        </View>
      ) : null}
      {questions.map((q, i) => (
        <QuestionCard
          key={i}
          n={i + 1}
          q={q}
          outcomes={outcomes}
          own={own}
          onChange={(next) => change(i, next)}
          onUp={i > 0 ? () => move(i, -1) : undefined}
          onDown={i < questions.length - 1 ? () => move(i, 1) : undefined}
          onRemove={() => onChange(questions.filter((_, j) => j !== i))}
        />
      ))}
      {questions.length < MAX_QUESTIONS ? (
        <View style={styles.start}>
          <Button label="Add a question" variant="secondary" icon="plus" compact onPress={() => onChange([...questions, emptyQuestion(questions.at(-1)?.type ?? 'multiple_choice')])} />
        </View>
      ) : null}
    </View>
  );
}

interface QuestionCardProps extends Teaches {
  n: number;
  q: QuestionForm;
  onChange: (q: QuestionForm) => void;
  onUp?: () => void;
  onDown?: () => void;
  onRemove: () => void;
}

function QuestionCard({ n, q, outcomes, own, onChange, onUp, onDown, onRemove }: QuestionCardProps) {
  const set = (patch: Partial<QuestionForm>) => onChange({ ...q, ...patch });
  return (
    <View style={styles.question}>
      <View style={styles.head}>
        <View style={styles.grow}>
          <Type role="cardTitle">{`Question ${n}`}</Type>
          <Type role="meta">{`${STYLE_LABELS[q.style]} · ${isAutoMarked(q.type) ? `${QUESTION_LABELS[q.type]} · Maple marks it` : `${QUESTION_LABELS[q.type]} · learners check it against your model answer`}`}</Type>
        </View>
        {onUp ? <IconButton icon="chevronUp" label={`Move question ${n} up`} onPress={onUp} /> : null}
        {onDown ? <IconButton icon="chevronDown" label={`Move question ${n} down`} onPress={onDown} /> : null}
        <IconButton icon="trash" label={`Remove question ${n}`} onPress={onRemove} />
      </View>
      <Pick title="Type">
        {QUESTION_TYPES.map((t) => (
          <Chip key={t} label={QUESTION_LABELS[t]} selected={q.type === t} onPress={() => (t === q.type ? undefined : onChange(retyped(q, t)))} />
        ))}
      </Pick>
      <Pick title="Style">
        {STYLES.map((style) => (
          <Chip key={style} label={STYLE_LABELS[style]} selected={q.style === style} onPress={() => set({ style })} />
        ))}
      </Pick>
      <Type role="meta">{STYLE_HINTS[q.style]}</Type>
      <Field label="Question" value={q.prompt} onChangeText={(prompt) => set({ prompt })} multiline maxLength={2000} />
      <Field
        label={q.style === 'applied' ? 'The real-life situation' : q.type === 'data_interpretation' ? 'The data learners interpret' : 'Data or passage'}
        hint={
          q.style === 'applied'
            ? 'A situation from learners’ lives, such as a farmer selling part of a harvest, with the figures they need.'
            : q.type === 'data_interpretation'
              ? 'A table, readings or a short passage, typed out.'
              : 'Optional: what the question works from.'
        }
        value={q.stimulus}
        onChangeText={(stimulus) => set({ stimulus })}
        multiline
        maxLength={4000}
      />
      <AnswerKey q={q} set={set} />
      {own !== null && outcomes.length > 1 ? (
        <SelectBox label="What it teaches" showLabel value={choiceOf(q.outcomeId === own ? null : q.outcomeId)} options={questionChoices(outcomes, own)} onChange={(key) => set({ outcomeId: outcomeOf(key) })} />
      ) : null}
      <View style={styles.pair}>
        <View style={styles.marks}>
          <Field label="Marks" hint="1 to 10; 1 if left empty." value={q.marks} onChangeText={(marks) => set({ marks })} keyboardType="number-pad" />
        </View>
        <View style={styles.grow}>
          <Field label="Explanation" hint="Optional: learners read it after they check their work." value={q.explanation} onChangeText={(explanation) => set({ explanation })} multiline maxLength={2000} />
        </View>
      </View>
    </View>
  );
}

function AnswerKey({ q, set }: { q: QuestionForm; set: (patch: Partial<QuestionForm>) => void }) {
  switch (q.type) {
    case 'multiple_choice':
      return <Options q={q} set={set} />;
    case 'short_answer':
      return (
        <View style={styles.group}>
          <TextList title="Answers it accepts" item="Answer" lines={q.accepted} max={MAX_ACCEPTED} maxLength={200} onChange={(accepted) => set({ accepted })} />
          <Type role="meta">Capital letters, extra spaces and a final full stop don’t count against a learner.</Type>
        </View>
      );
    case 'calculation':
      return (
        <View style={styles.pair}>
          <View style={styles.grow}>
            <Field label="Answer" value={q.number} onChangeText={(number) => set({ number })} keyboardType="numbers-and-punctuation" />
          </View>
          <View style={styles.grow}>
            <Field label="Allowed difference" hint="Optional: how far off still counts." value={q.tolerance} onChangeText={(tolerance) => set({ tolerance })} keyboardType="numbers-and-punctuation" />
          </View>
          <View style={styles.grow}>
            <Field label="Unit" hint="Optional, e.g. litres." value={q.unit} onChangeText={(unit) => set({ unit })} maxLength={20} />
          </View>
        </View>
      );
    case 'matching':
      return <Pairs pairs={q.pairs} onChange={(pairs) => set({ pairs })} />;
  }
  return <Field label="Model answer" hint="What a full answer says. Learners compare theirs with it and say how close they came." value={q.modelAnswer} onChangeText={(modelAnswer) => set({ modelAnswer })} multiline maxLength={2000} />;
}

function Options({ q, set }: { q: QuestionForm; set: (patch: Partial<QuestionForm>) => void }) {
  const remove = (i: number) => {
    const answer = q.answer === i ? null : q.answer !== null && q.answer > i ? q.answer - 1 : q.answer;
    set({ options: q.options.filter((_, j) => j !== i), answer });
  };
  return (
    <View style={styles.group}>
      <Type role="label">Options</Type>
      {q.options.map((o, i) => (
        <View key={i} style={styles.line}>
          <View style={styles.grow}>
            <Field label={`Option ${LETTERS[i]}`} value={o} onChangeText={(v) => set({ options: q.options.map((x, j) => (j === i ? v : x)) })} maxLength={200} />
          </View>
          {q.options.length > 2 ? <IconButton icon="trash" label={`Remove option ${LETTERS[i]}`} onPress={() => remove(i)} /> : null}
        </View>
      ))}
      {q.options.length < MAX_OPTIONS ? (
        <View style={styles.start}>
          <Button label="Add an option" variant="secondary" icon="plus" compact onPress={() => set({ options: [...q.options, ''] })} />
        </View>
      ) : null}
      <Pick title="The right option">
        {q.options.map((o, i) => (
          <Chip key={i} label={o.trim() ? `${LETTERS[i]}: ${o.trim()}` : LETTERS[i]} selected={q.answer === i} onPress={() => set({ answer: i })} />
        ))}
      </Pick>
    </View>
  );
}

function Pairs({ pairs, onChange }: { pairs: readonly PairForm[]; onChange: (pairs: PairForm[]) => void }) {
  const change = (i: number, patch: Partial<PairForm>) => onChange(pairs.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  return (
    <View style={styles.group}>
      <Type role="label">Pairs to match</Type>
      <Type role="meta">Learners see the left-hand items in this order and the right-hand ones in alphabetical order.</Type>
      {pairs.map((p, i) => (
        <View key={i} style={styles.line}>
          <View style={styles.grow}>
            <Field label={`Left ${i + 1}`} value={p.left} onChangeText={(left) => change(i, { left })} maxLength={200} />
          </View>
          <View style={styles.grow}>
            <Field label={`Matches ${i + 1}`} value={p.right} onChangeText={(right) => change(i, { right })} maxLength={200} />
          </View>
          {pairs.length > 2 ? <IconButton icon="trash" label={`Remove pair ${i + 1}`} onPress={() => onChange(pairs.filter((_, j) => j !== i))} /> : null}
        </View>
      ))}
      {pairs.length < MAX_PAIRS ? (
        <View style={styles.start}>
          <Button label="Add a pair" variant="secondary" icon="plus" compact onPress={() => onChange([...pairs, { left: '', right: '' }])} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  balance: { gap: Spacing.half, padding: Spacing.two, borderRadius: Radii.card, backgroundColor: Maple.blueSoft },
  list: { gap: Spacing.four },
  question: { gap: Spacing.three, padding: Spacing.three, borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.card },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  group: { gap: Spacing.two },
  line: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.two },
  pair: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.three },
  marks: { flexBasis: 120, flexGrow: 0 },
  grow: { flexGrow: 1, flexShrink: 1, flexBasis: 180, minWidth: 180 },
  start: { alignItems: 'flex-start' },
});
