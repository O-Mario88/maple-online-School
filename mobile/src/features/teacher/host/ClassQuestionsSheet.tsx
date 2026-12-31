/**
 * The questions for a live class, opened from the host console's Pulse Quiz card: the teacher writes votes, problems
 * whose solutions the class compares, and an end task; puts them to the class; and reads the answers.
 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Chip, ChipRow, Field, Type } from '@/components/ui';
import { Sheet } from '@/components/ui/Sheet';
import { Maple, Radii, Space } from '@/constants/maple';
import { toast } from '@/lib/toast';

import {
  answeredLine, emptyDraft, inputFrom, KIND_CHOICES, LETTERS, MAX_CLASS_QUESTIONS, MAX_OPTION, MAX_QUESTION, MAX_SHARED, type QuestionDraft, votesLine,
} from './class-questions';
import type { ClassQuestion, ClassQuestions, QuestionActions } from './class-questions-api';
import { HOST_QUIZ_SECONDS } from './host-frame';

const A_MINUTE = 60;
const STATE: Readonly<Record<ClassQuestion['state'], string>> = { draft: 'Not asked yet', open: 'With the class', closed: 'Closed' };

type Run = (change: Promise<string | undefined>) => void;

/** How to put a question to the class. A vote is timed; a problem waits for the teacher; an end task stays open. */
function Ask({ q, actions, run }: { q: ClassQuestion; actions: QuestionActions; run: Run }) {
  if (q.kind === 'exit') return <Button label="Give End Task" compact onPress={() => run(actions.open(q.id))} />;
  if (q.kind === 'compare') return <Button label="Put to Class" compact onPress={() => run(actions.open(q.id))} />;
  return (
    <>
      <Button label={`Launch (${HOST_QUIZ_SECONDS}s)`} compact onPress={() => run(actions.open(q.id, HOST_QUIZ_SECONDS))} />
      <Button label="Launch (1 min)" variant="secondary" compact onPress={() => run(actions.open(q.id, A_MINUTE))} />
    </>
  );
}

function Totals({ q }: { q: ClassQuestion }) {
  return (
    <View>
      {q.options.map((option, i) => (
        <Type key={option} role="body">
          {`${LETTERS[i]}. ${option}${q.state === 'closed' ? ` · ${votesLine(q.totals[i] ?? 0)}` : ''}${q.correct === i ? ' · Right answer' : ''}`}
        </Type>
      ))}
    </View>
  );
}

/** What learners wrote. Once a problem has closed, the teacher picks which solutions the class sees. */
function Written({ q, actions, run }: { q: ClassQuestion; actions: QuestionActions; run: Run }) {
  const shown = q.answers.filter((a) => a.shared).map((a) => a.learner);
  const picking = q.kind === 'compare' && q.state === 'closed';
  if (q.answers.length === 0) return null;
  return (
    <View style={styles.answers}>
      {picking ? <Type role="meta">{`Choose up to ${MAX_SHARED} to show. The class sees the solution, never the name.`}</Type> : null}
      {q.answers.map((a) => (
        <View key={a.learner} style={styles.answer}>
          <Type role="meta">{a.name}</Type>
          <Type role="body">{a.answer}</Type>
          {picking ? (
            <View style={styles.row}>
              <Button
                label={a.shared ? 'Stop Showing' : 'Show to Class'}
                accessibilityLabel={`${a.shared ? 'Stop showing' : 'Show'} the solution by ${a.name}`}
                variant={a.shared ? 'primary' : 'secondary'}
                compact
                disabled={!a.shared && shown.length >= MAX_SHARED}
                onPress={() => run(actions.share(q.id, a.shared ? shown.filter((l) => l !== a.learner) : [...shown, a.learner]))}
              />
            </View>
          ) : null}
        </View>
      ))}
    </View>
  );
}

function Question({ q, learners, actions, run }: { q: ClassQuestion; learners: number; actions: QuestionActions; run: Run }) {
  const kind = KIND_CHOICES.find((k) => k.value === q.kind)?.label ?? '';
  return (
    <View style={styles.question}>
      <Type role="meta">{[kind, STATE[q.state], ...(q.state === 'draft' ? [] : [answeredLine(q, learners)])].join(' · ')}</Type>
      <Type role="cardTitle">{q.question}</Type>
      {q.kind === 'vote' ? <Totals q={q} /> : <Written q={q} actions={actions} run={run} />}
      <View style={styles.row}>
        {q.state === 'draft' ? <Ask q={q} actions={actions} run={run} /> : null}
        {q.state === 'open' ? <Button label="Close It" accessibilityLabel={`Close: ${q.question}`} compact onPress={() => run(actions.close(q.id))} /> : null}
        {q.answered === 0 && q.state !== 'open' ? (
          <Button label="Remove" accessibilityLabel={`Remove: ${q.question}`} variant="ghost" compact onPress={() => run(actions.remove(q.id))} />
        ) : null}
      </View>
    </View>
  );
}

function Options({ draft, onChange }: { draft: QuestionDraft; onChange: (patch: Partial<QuestionDraft>) => void }) {
  return (
    <>
      {draft.options.map((option, i) => (
        <Field
          key={LETTERS[i]}
          label={i < 2 ? `Option ${LETTERS[i]}` : `Option ${LETTERS[i]} (optional)`}
          value={option}
          onChangeText={(words) => onChange({ options: draft.options.map((o, at) => (at === i ? words : o)) })}
          maxLength={MAX_OPTION}
        />
      ))}
      <Type role="label">Right answer</Type>
      <ChipRow>
        <Chip label="None" selected={draft.correct === null} onPress={() => onChange({ correct: null })} />
        {LETTERS.map((letter, i) => (
          <Chip key={letter} label={letter} selected={draft.correct === i} onPress={() => onChange({ correct: i })} />
        ))}
      </ChipRow>
    </>
  );
}

function NewQuestion({ draft, setDraft, actions }: { draft: QuestionDraft; setDraft: (d: QuestionDraft) => void; actions: QuestionActions }) {
  const [busy, setBusy] = useState(false);
  const change = (patch: Partial<QuestionDraft>) => setDraft({ ...draft, ...patch });
  const save = async () => {
    const input = inputFrom(draft);
    if (typeof input === 'string') {
      toast(input);
      return;
    }
    setBusy(true);
    const problem = await actions.ask(input);
    setBusy(false);
    toast(problem ?? 'Question saved. The class sees it when you put it to them.');
    if (!problem) setDraft(emptyDraft(draft.kind));
  };
  return (
    <View style={styles.question}>
      <Type role="sectionTitle">Write a question</Type>
      <ChipRow>
        {KIND_CHOICES.map((k) => (
          <Chip key={k.value} label={k.label} selected={draft.kind === k.value} onPress={() => change({ kind: k.value })} />
        ))}
      </ChipRow>
      <Type role="meta">{KIND_CHOICES.find((k) => k.value === draft.kind)?.hint ?? ''}</Type>
      <Field label="Question" value={draft.question} onChangeText={(question) => change({ question })} multiline maxLength={MAX_QUESTION} />
      {draft.kind === 'vote' ? <Options draft={draft} onChange={change} /> : null}
      <View style={styles.row}>
        <Button label="Save Question" compact disabled={busy} onPress={() => void save()} />
      </View>
    </View>
  );
}

interface SheetProps {
  visible: boolean;
  onClose: () => void;
  data: ClassQuestions;
  actions: QuestionActions;
}

export function ClassQuestionsSheet({ visible, onClose, data, actions }: SheetProps) {
  // Kept here, so a question half written survives closing the sheet.
  const [draft, setDraft] = useState(emptyDraft);
  const run: Run = (change) => void change.then((problem) => problem && toast(problem));
  return (
    <Sheet visible={visible} title="Class questions" onClose={onClose}>
      <Type role="bodySecondary">Learners answer on their lesson page, whatever room the class meets in. Answers aren&apos;t marked.</Type>
      {data.questions.map((q) => (
        <Question key={q.id} q={q} learners={data.learners} actions={actions} run={run} />
      ))}
      {data.questions.length < MAX_CLASS_QUESTIONS ? <NewQuestion draft={draft} setDraft={setDraft} actions={actions} /> : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  question: { gap: Space.sm, borderTopWidth: 1, borderTopColor: Maple.border, paddingTop: Space.md },
  answers: { backgroundColor: Maple.subtle, borderRadius: Radii.control, padding: Space.md, gap: Space.sm },
  answer: { gap: Space.xxs },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm },
});
