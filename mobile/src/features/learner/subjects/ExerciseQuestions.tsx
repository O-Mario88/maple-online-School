/**
 * One exercise question as a learner answers it, and as it reads once Maple has marked it (docs/curriculum-cbc.md
 * phase 5d). Answering: options to choose from, a short answer, a number, a match for each left-hand item, or a
 * written answer. Marked: what they gave, whether it was right, what was expected and why; for a written answer,
 * the model answer and how close they say they came.
 */
import { View } from 'react-native';

import { Badge, Field, Tap, Type } from '@/components/ui';

import { st } from './ActivityWorkspace';
import { type AnswerDraft, type ExerciseAnswer, type ExerciseResult, expectedAnswer, givenAnswer, isWritten, type LearnerExerciseQuestion, type SelfCheck, SELF_CHECK_LABELS, SELF_CHECKS } from './exercise';

const LETTERS = 'ABCDEF';

const WRITTEN_HINTS: Readonly<Partial<Record<LearnerExerciseQuestion['type'], string>>> = {
  structured: 'Answer each part in turn.',
  written_explanation: 'Explain in your own words.',
  problem_solving: 'Show your working, then your answer.',
  data_interpretation: 'Use the data above.',
  practical_observation: 'Say what you would observe, and why.',
};

/**
 * The question's number, marks, wording and the data it works from. An applied question, Maple's competency-based
 * kind, sets out its real-life situation first, and the question follows from it.
 */
function Prompt({ n, q }: { n: number; q: LearnerExerciseQuestion }) {
  const applied = q.style === 'applied';
  const situation = q.stimulus ? (
    <View style={st.band}>
      {applied ? <Type role="label">The situation</Type> : null}
      <Type role="bodySecondary">{q.stimulus}</Type>
    </View>
  ) : null;
  return (
    <>
      <View style={st.badges}>
        <Type role="label" style={st.name}>{`Question ${n}`}</Type>
        {applied ? <Badge label="Real-life situation" tone="accent" /> : null}
        <Badge label={q.marks === 1 ? '1 mark' : `${q.marks} marks`} />
      </View>
      {applied ? situation : null}
      <Type role="body">{q.prompt}</Type>
      {applied ? null : situation}
    </>
  );
}

interface AnswerProps {
  n: number;
  q: LearnerExerciseQuestion;
  draft: AnswerDraft;
  onChange: (draft: AnswerDraft) => void;
}

/** A question to answer. */
export function AnswerQuestion({ n, q, draft, onChange }: AnswerProps) {
  return (
    <View style={st.block}>
      <Prompt n={n} q={q} />
      <AnswerInput n={n} q={q} draft={draft} onChange={onChange} />
    </View>
  );
}

function AnswerInput({ n, q, draft, onChange }: AnswerProps) {
  switch (q.type) {
    case 'multiple_choice':
      return (
        <View style={st.stackTight} accessibilityRole="radiogroup" accessibilityLabel={`Question ${n}`}>
          {q.options.map((o, i) => {
            const on = draft.choice === i;
            return (
              <Tap key={i} role="radio" checked={on} label={`${LETTERS[i]}: ${o}`} onPress={() => onChange({ choice: i })} style={[st.option, on && st.optionOn]} hoverStyle={st.optionHover}>
                <Type role={on ? 'label' : 'bodySecondary'}>{`${LETTERS[i]}.  ${o}`}</Type>
              </Tap>
            );
          })}
        </View>
      );
    case 'short_answer':
      return <Field label="Your answer" value={draft.text ?? ''} onChangeText={(text) => onChange({ text })} maxLength={200} />;
    case 'calculation':
      return <Field label={q.unit ? `Your answer, in ${q.unit}` : 'Your answer'} hint="A number." value={draft.number ?? ''} onChangeText={(number) => onChange({ number })} keyboardType="numbers-and-punctuation" />;
    case 'matching': {
      const matches = draft.matches ?? q.lefts.map(() => null);
      return (
        <View style={st.stackTight}>
          <Type role="meta">Choose the match for each item.</Type>
          {q.lefts.map((left, i) => (
            <View key={i} style={st.stackTight} accessibilityRole="radiogroup" accessibilityLabel={left}>
              <Type role="label">{left}</Type>
              <View style={st.options}>
                {q.rights.map((right) => {
                  const on = matches[i] === right;
                  return (
                    <Tap key={right} role="radio" checked={on} label={`${left} matches ${right}`} onPress={() => onChange({ matches: matches.map((m, j) => (j === i ? right : m)) })} style={[st.option, on && st.optionOn]} hoverStyle={st.optionHover}>
                      <Type role={on ? 'label' : 'meta'}>{right}</Type>
                    </Tap>
                  );
                })}
              </View>
            </View>
          ))}
        </View>
      );
    }
  }
  return <Field label="Your answer" hint={WRITTEN_HINTS[q.type]} value={draft.text ?? ''} onChangeText={(text) => onChange({ text })} multiline maxLength={4000} />;
}

interface MarkedProps {
  n: number;
  q: LearnerExerciseQuestion;
  answer: ExerciseAnswer | undefined;
  result: ExerciseResult | undefined;
  check: SelfCheck | undefined;
  /** Saves how close a written answer came; it may be finished even after the exercise closes. */
  onCheck?: (check: SelfCheck) => void;
}

/** A question as Maple marked it, with what was expected and why. */
export function MarkedQuestion({ n, q, answer, result, check, onCheck }: MarkedProps) {
  const written = isWritten(q.type);
  const marks = result ? `${result.marks}/${result.max}` : '';
  const verdict = written ? (check ? { label: `${SELF_CHECK_LABELS[check]} · ${marks}`, tone: 'neutral' as const } : { label: 'Check it', tone: 'info' as const }) : result?.correct ? { label: `Correct · ${marks}`, tone: 'good' as const } : { label: `Not quite · ${marks}`, tone: 'warning' as const };
  return (
    <View style={st.block}>
      <Prompt n={n} q={q} />
      <View style={st.badges}>
        <Type role="meta" style={st.name}>{`Your answer: ${givenAnswer(q, answer) || '—'}`}</Type>
        <Badge label={verdict.label} tone={verdict.tone} />
      </View>
      <View style={st.band}>
        <Type role="label">{written ? 'Model answer' : 'Answer'}</Type>
        <Type role="bodySecondary">{expectedAnswer(q)}</Type>
        {q.explanation ? <Type role="meta">{q.explanation}</Type> : null}
      </View>
      {written && onCheck ? (
        <View style={st.stackTight} accessibilityRole="radiogroup" accessibilityLabel={`How close was your answer to question ${n}?`}>
          <Type role="label">How close did you come?</Type>
          <View style={st.options}>
            {SELF_CHECKS.map((c) => {
              const on = check === c;
              return (
                <Tap key={c} role="radio" checked={on} label={`Question ${n}: ${SELF_CHECK_LABELS[c]}`} onPress={() => onCheck(c)} style={[st.option, on && st.optionOn]} hoverStyle={st.optionHover}>
                  <Type role={on ? 'label' : 'meta'}>{SELF_CHECK_LABELS[c]}</Type>
                </Tap>
              );
            })}
          </View>
          <Type role="meta">Got it earns the marks, partly half of them, not yet none.</Type>
        </View>
      ) : null}
    </View>
  );
}
