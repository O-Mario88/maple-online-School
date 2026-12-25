/**
 * An exercise as a learner practises it (docs/curriculum-cbc.md phase 5d), inside the subject's Exercises tab or a
 * topic workspace (?exercise=, so Back returns there). First what it practises: the topic, the learning outcome, the
 * difficulty and its marks. The learner answers every question and checks their work; Maple marks what has one right
 * answer at once, and for a written answer the learner reads the model answer and says how close they came. The
 * marked try shows what was expected and why, the score and what it says about the outcome, and on a gap the
 * topic's resources that cover the outcome. They may try again as often as they like; practice is never part of
 * their competency record.
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Badge, Banner, Button, ErrorText, Loading, Type } from '@/components/ui';
import { DESIGN_DATA } from '@/lib/mock';

import { st } from './ActivityWorkspace';
import { ATTEMPT_STATUS, DIFFICULTY, type Drafts, type ExercisePractice, followUps, missingLine, toAnswers } from './exercise';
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
  const back = <Button label={inTopic ? 'Back to the topic' : 'All exercises'} variant="tertiary" size="compact" onPress={() => router.setParams({ exercise: undefined })} />;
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
      <About practice={view.data} />
      {/* Keyed by the try, so a new try starts with a clean page. */}
      <Practice key={view.data.attempt?.id ?? 0} subjectKey={subjectKey} practice={view.data} inTopic={inTopic} />
    </View>
  );
}

function About({ practice }: { practice: ExercisePractice }) {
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
      <Type role="meta">Practice only: it never counts towards your competency record, so try it as often as you like.</Type>
    </View>
  );
}

interface PracticeProps {
  subjectKey: string;
  practice: ExercisePractice;
  inTopic: boolean;
}

function Practice({ subjectKey, practice, inTopic }: PracticeProps) {
  const { exercise: e, attempt } = practice;
  const [answering, setAnswering] = useState(attempt === null);
  if (answering || !attempt) return <Answering subjectKey={subjectKey} practice={practice} onCancel={attempt ? () => setAnswering(false) : undefined} />;
  const open = e.status === 'published';
  return (
    <View style={st.stack}>
      <Marked subjectKey={subjectKey} practice={practice} />
      {attempt.status === 'gap' || attempt.status === 'developing' ? <Revisit subjectKey={subjectKey} practice={practice} inTopic={inTopic} /> : null}
      {open ? (
        <View style={st.actions}>
          <Button label="Try again" icon="restart" onPress={() => setAnswering(true)} />
        </View>
      ) : (
        <Banner tone="warning" title="This exercise is closed" body="Your tries stay here to read." />
      )}
    </View>
  );
}

function Answering({ subjectKey, practice, onCancel }: { subjectKey: string; practice: ExercisePractice; onCancel?: () => void }) {
  const { check } = useExerciseTries(subjectKey, practice.exercise.id);
  const [drafts, setDrafts] = useState<Drafts>({});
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
            setDrafts((d) => ({ ...d, [String(q.id)]: draft }));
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
      {/* Where this stands waits for Edwin's approval, so only builds with the design's data draw it. */}
      {DESIGN_DATA ? <ThinkAgain attempt={attempt} questions={practice.exercise.questions} busy={think.isPending} onSave={(thought) => think.mutate(thought)} /> : null}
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
