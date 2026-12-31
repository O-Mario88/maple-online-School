/**
 * A real class in the host console's Pulse Quiz card: the question the class has, or the next to ask, in the card's own
 * look, with its clock and launch button. While a vote is open the teacher sees how many have answered, not what.
 */
import { useCallback, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { useSecondsLeft } from '@/lib/countdown';
import { toast } from '@/lib/toast';

import { answeredLine, LETTERS, onTheCard, votesLine } from './class-questions';
import { type ClassQuestion, type ClassQuestions, type QuestionActions, useClassQuestions, useQuestionActions } from './class-questions-api';
import { ClassQuestionsSheet } from './ClassQuestionsSheet';
import { HOST_QUIZ_SECONDS, type HostQuiz } from './host-frame';
import { s } from './HostRightPanels';

const NONE: ClassQuestions = { learners: 0, questions: [] };

function Option({ q, at }: { q: ClassQuestion; at: number }) {
  const right = q.correct === at;
  return (
    <View style={[s.quizOptRow, right && s.quizOptRowCorrect]}>
      <View style={[s.optLetterCircle, right && s.optLetterCircleCorrect]}>
        <Text style={[s.optLetterText, right && s.optLetterTextCorrect]}>{LETTERS[at]}</Text>
      </View>
      <Text style={[s.optFormula, right && s.optFormulaCorrect]}>{q.options[at]}</Text>
      <View style={{ flex: 1 }} />
      {q.state === 'closed' ? <Text style={[s.optFormula, s.optFormulaCorrect]}>{votesLine(q.totals[at] ?? 0)}</Text> : null}
      {right ? (
        <View style={s.optCheckCircle}>
          <Text style={s.optCheckMark}>✓</Text>
        </View>
      ) : null}
    </View>
  );
}

/** The card's one button: put the question to the class, close it, or move on to the next. */
function buttonFor(q: ClassQuestion, left: number | null, more: boolean): string | null {
  if (q.state === 'closed') return more ? 'Next Question' : null;
  if (q.state === 'draft') return q.kind === 'vote' ? `Launch to Class (${HOST_QUIZ_SECONDS}s)` : 'Put to Class';
  if (left === null) return 'Close It';
  return left > 0 ? `Live in Class (${left}s)...` : 'Taking the last answers...';
}

function CardBody({ data, q, failed, left, onPress, actions }: { data: ClassQuestions; q: ClassQuestion | null; failed: boolean; left: number | null; onPress: () => void; actions: QuestionActions }) {
  const [open, setOpen] = useState(false);
  const button = q ? buttonFor(q, left, data.questions.some((x) => x.state === 'draft' && x.kind !== 'exit')) : null;
  const empty = failed ? 'Could not load the class questions.' : 'Write a question for your class to answer during the lesson.';
  return (
    <>
      <Text style={s.quizQuestion}>{q?.question ?? empty}</Text>
      {q && q.options.length > 0 ? (
        <View style={s.quizOptions}>
          {q.options.map((option, i) => (
            <Option key={option} q={q} at={i} />
          ))}
        </View>
      ) : null}
      {q && q.state !== 'draft' ? <Text style={s.quizQuestion}>{answeredLine(q, data.learners)}</Text> : null}
      {button ? (
        <Pressable accessibilityRole="button" style={[s.launchBtn, q?.state === 'open' && s.launchBtnActive]} onPress={onPress}>
          <Text style={s.launchBtnText}>{button}</Text>
        </Pressable>
      ) : null}
      <Pressable accessibilityRole="button" style={[s.manageBtn, { alignItems: 'center', paddingVertical: 6 }]} onPress={() => setOpen(true)}>
        <Text style={s.manageBtnText}>Class Questions</Text>
      </Pressable>
      <ClassQuestionsSheet visible={open} onClose={() => setOpen(false)} data={data} actions={actions} />
    </>
  );
}

/** The card for this session, or nothing without one. */
export function useClassQuiz(session: number | null): HostQuiz | undefined {
  const asked = useClassQuestions(session);
  const actions = useQuestionActions(session);
  const data = asked.data ?? NONE;
  // A question stays on the card once it closes, so its answers are read before the next one.
  const [held, setHeld] = useState<number | null>(null);
  const q = onTheCard(data.questions, held);
  if (q?.state === 'open' && q.id !== held) setHeld(q.id);
  const left = useSecondsLeft(q?.state === 'open' ? q.closes_in : null, asked.dataUpdatedAt);

  const run = useCallback((change: Promise<string | undefined>) => void change.then((problem) => problem && toast(problem)), []);
  // The console's other Pulse Quiz buttons only ever launch; closing a question is done on the card.
  const launch = useCallback(() => {
    if (q?.state === 'draft') run(actions.open(q.id, q.kind === 'vote' ? HOST_QUIZ_SECONDS : undefined));
    else toast(q?.state === 'open' ? 'The class has a question already.' : 'Write the next question in Class Questions.');
  }, [q, run, actions]);
  const onCard = useCallback(() => {
    if (q?.state === 'closed') setHeld(null);
    else if (q?.state !== 'open') launch();
    else if (left === null) run(actions.close(q.id));
  }, [q, left, launch, run, actions]);

  return useMemo(() => {
    if (session === null) return undefined;
    return {
      seconds: left ?? HOST_QUIZ_SECONDS,
      running: left !== null && left > 0,
      launch,
      body: <CardBody data={data} q={q} failed={asked.isError} left={left} onPress={onCard} actions={actions} />,
    };
  }, [session, left, data, q, asked.isError, launch, onCard, actions]);
}
