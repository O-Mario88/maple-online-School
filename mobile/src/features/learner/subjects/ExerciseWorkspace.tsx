/**
 * An exercise as a learner practises it (docs/curriculum-cbc.md phase 5d), inside the subject's Exercises tab or a
 * topic workspace (?exercise=, so Back returns there). First what it practises: the topic, the learning outcome, the
 * difficulty and its marks. The learner answers every question and checks their work; Maple marks what has one right
 * answer at once, and for a written answer the learner reads the model answer and says how close they came. The
 * marked try shows what was expected and why, the score and what it says about the outcome, and on a gap the
 * topic's resources that cover the outcome. They may try again as often as they like; the first
 * try can count in their Skill Tree, and no try is a teacher's assessment of an outcome.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { useNextInSight } from '@/components/shell/bring-into-view';
import { Badge, Banner, Button, ErrorText, Loading, Type } from '@/components/ui';
import { useKeptText } from '@/lib/work/kept-words';

import { st } from './ActivityWorkspace';
import { ATTEMPT_STATUS, DIFFICULTY, draftsFrom, type ExercisePractice, firstTryNote, followUps, missingLine, toAnswers } from './exercise';
import { AnswerQuestion, MarkedQuestion } from './ExerciseQuestions';
import { Heading, ResourceRow, RowList } from './SubjectParts';
import { useExerciseTries, useLearnerExercise, useProgress, useSubjectTopic } from './subjects-api';
import { ThinkAgain } from './ThinkAgain';
import { alignmentBadge } from './topic-workspace';

const MAX_FOLLOW_UPS = 3;

interface ExerciseWorkspaceProps {
  subjectKey: string;
  exercise: number;
  /** Opened inside the topic workspace rather than the Exercises tab. */
  inTopic?: boolean;
}

export function ExerciseWorkspace({ subjectKey, exercise, inTopic = false }: ExerciseWorkspaceProps) {
  const view = useLearnerExercise(subjectKey, exercise);
  // A later check (?again=1) asks for the work afresh, so it opens on the questions and not on the last answers.
  const { again } = useLocalSearchParams<{ again?: string }>();
  const afresh = again === '1';
  const back = <Button label={inTopic ? 'Back to the topic' : 'All exercises'} variant="tertiary" size="compact" onPress={() => router.setParams({ exercise: undefined, again: undefined })} />;
  if (view.isPending) return <Loading label="Loading the exercise" />;
  if (view.isError) {
    return (
      <View style={st.stack}>
        <Heading icon="edit" title="Exercise" action={back} />
        <ErrorText message={view.error.message} />
        <View style={st.row}>
          <Button label="Try again" variant="secondary" size="compact" onPress={() => void view.refetch()} />
        </View>
      </View>
    );
  }
  return (
    <View style={st.stack}>
      <Heading icon="edit" title={view.data.exercise.title} action={back} />
      <About subjectKey={subjectKey} practice={view.data} />
      <Practice key={`${view.data.exercise.id} ${afresh}`} subjectKey={subjectKey} practice={view.data} inTopic={inTopic} afresh={afresh && view.data.exercise.status === 'published'} />
    </View>
  );
}

function About({ subjectKey, practice }: { subjectKey: string; practice: ExercisePractice }) {
  const e = practice.exercise;
  const tries = practice.attempts === 0 ? 'Not tried yet' : `${practice.attempts} ${practice.attempts === 1 ? 'try' : 'tries'}${practice.best === null ? '' : `, best ${practice.best}%`}`;
  return (
    <View style={st.band}>
      <View style={st.badges}>
        <Badge label={DIFFICULTY[e.difficulty]} tone="accent" />
        <Badge label={`${e.questions.length} ${e.questions.length === 1 ? 'question' : 'questions'} · ${e.max_score} marks`} />
        <Type role="meta">{tries}</Type>
      </View>
      <Type role="label">{e.topic_name}</Type>
      {e.outcome ? <Type role="bodySecondary">{`Practises: ${e.outcome}`}</Type> : null}
      {e.instructions ? <Type role="bodySecondary">{e.instructions}</Type> : null}
      <Type role="meta">{firstTryNote(subjectKey)}</Type>
    </View>
  );
}

interface PracticeProps {
  subjectKey: string;
  practice: ExercisePractice;
  inTopic: boolean;
}

/** The questions to answer, or the marked try. Going from one to the other starts at its top: the button is at the foot. */
function Practice({ subjectKey, practice, inTopic, afresh }: PracticeProps & { afresh: boolean }) {
  const { attempt } = practice;
  // The try being bettered, so a new try's marks show as soon as they are in.
  const [again, setAgain] = useState<number | null>(afresh ? (attempt?.id ?? null) : null);
  const answering = attempt === null || again === attempt.id;
  const top = useNextInSight(`${attempt?.id ?? 0} ${answering ? 'answering' : 'marked'}`, true, true);
  return (
    <View ref={top}>
      {answering ? (
        // Keyed by the try, so a new try starts with a clean page.
        <Answering key={attempt?.id ?? 0} subjectKey={subjectKey} practice={practice} onCancel={attempt ? () => setAgain(null) : undefined} />
      ) : (
        <MarkedTry key={attempt.id} subjectKey={subjectKey} practice={practice} inTopic={inTopic} onAgain={() => setAgain(attempt.id)} />
      )}
    </View>
  );
}

function MarkedTry({ subjectKey, practice, inTopic, onAgain }: PracticeProps & { onAgain: () => void }) {
  const { exercise: e, attempt } = practice;
  if (!attempt) return null;
  const open = e.status === 'published';
  return (
    <View style={st.stack}>
      <Marked subjectKey={subjectKey} practice={practice} />
      {attempt.status === 'gap' || attempt.status === 'developing' ? <Revisit subjectKey={subjectKey} practice={practice} inTopic={inTopic} /> : null}
      {open ? (
        <View style={st.actions}>
          <Button label="Try again" icon="restart" onPress={onAgain} />
        </View>
      ) : (
        <Banner tone="warning" title="This exercise is closed" body="Your tries stay here to read." />
      )}
    </View>
  );
}

function Answering({ subjectKey, practice, onCancel }: { subjectKey: string; practice: ExercisePractice; onCancel?: () => void }) {
  const { check } = useExerciseTries(subjectKey, practice.exercise.id);
  const [written, setWritten] = useKeptText(`exercise.${practice.exercise.id}`, '');
  const drafts = draftsFrom(written);
  const [problem, setProblem] = useState('');
  const questions = practice.exercise.questions;
  const submit = async () => {
    const { answers, missing } = toAnswers(questions, drafts);
    if (missing.length > 0) {
      setProblem(missingLine(missing));
      return;
    }
    setProblem('');
    try {
      await check.mutateAsync(answers);
      setWritten('');
    } catch {
      // The API's reason shows under the button.
    }
  };
  return (
    <View style={st.stack}>
      {questions.map((q, i) => (
        <AnswerQuestion
          key={q.id}
          n={i + 1}
          q={q}
          draft={drafts[String(q.id)] ?? {}}
          onChange={(draft) => {
            setWritten(JSON.stringify({ ...drafts, [String(q.id)]: draft }));
            setProblem('');
          }}
        />
      ))}
      {problem ? <Banner tone="warning" title="Not yet" body={problem} /> : null}
      <ErrorText message={check.error?.message} />
      <View style={st.actions}>
        <Button label="Check my work" icon="check" onPress={submit} busyLabel="Checking…" />
        {onCancel ? <Button label="Back to my last try" variant="tertiary" onPress={onCancel} /> : null}
      </View>
    </View>
  );
}

function Marked({ subjectKey, practice }: { subjectKey: string; practice: ExercisePractice }) {
  const { selfCheck, think } = useExerciseTries(subjectKey, practice.exercise.id);
  const attempt = practice.attempt;
  if (!attempt) return null;
  const status = ATTEMPT_STATUS[attempt.status];
  const results = new Map(attempt.results.map((r) => [r.question, r]));
  return (
    <View style={st.stack}>
      <View style={st.block}>
        <View style={st.badges}>
          <Type role="cardTitle" style={st.name}>{`${attempt.score} out of ${attempt.max_score} (${attempt.percent}%)`}</Type>
          <Badge label={status.label} tone={status.tone} />
        </View>
        <Type role="bodySecondary">{status.body}</Type>
      </View>
      {practice.exercise.questions.map((q, i) => (
        <MarkedQuestion
          key={q.id}
          n={i + 1}
          q={q}
          answer={attempt.answers[String(q.id)]}
          result={results.get(q.id)}
          check={attempt.self_checks[String(q.id)]}
          onCheck={(c) => selfCheck.mutate({ [String(q.id)]: c })}
        />
      ))}
      <ErrorText message={selfCheck.error?.message} />
      <ThinkAgain attempt={attempt} questions={practice.exercise.questions} busy={think.isPending} onSave={(thought) => think.mutate(thought)} />
      <ErrorText message={think.error?.message} />
    </View>
  );
}

/** The topic's resources that cover the outcome, after a try that shows it still developing or a gap. */
function Revisit({ subjectKey, practice, inTopic }: PracticeProps) {
  const e = practice.exercise;
  const topic = useSubjectTopic(subjectKey, e.topic_id);
  const progress = useProgress();
  const resources = followUps(topic.data?.resources ?? [], e.outcome_id).slice(0, MAX_FOLLOW_UPS);
  return (
    <View style={st.stack}>
      <Heading icon="book" title="Revisit the topic" action={inTopic ? undefined : <Button label="Open the topic" variant="tertiary" size="compact" onPress={() => router.setParams({ tab: 'topics', topic: String(e.topic_id), exercise: undefined })} />} />
      {topic.isPending ? <Loading label="Finding resources on the outcome" /> : null}
      {topic.data && resources.length === 0 ? <Type role="bodySecondary">No resource covers this outcome yet. The topic’s lessons and books are the place to start.</Type> : null}
      {resources.length > 0 ? (
        <RowList>
          {resources.map((r) => (
            <ResourceRow key={r.id} id={r.id} title={r.title} contentType={r.content_type} detail="Covers this outcome" percent={progress.get(r.id) ?? null} badge={alignmentBadge(r.alignment)} />
          ))}
        </RowList>
      ) : null}
    </View>
  );
}
