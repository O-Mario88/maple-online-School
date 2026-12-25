/**
 * One question to think again about after a try at an exercise: what went wrong in a wrong answer, or why a right one
 * is right. The Go API asks it only now and then (activities.AskAfter), so practice stays quick; the learner may
 * leave it, and it never changes the score.
 */
import { View } from 'react-native';

import { Button, Field, Type } from '@/components/ui';
import { useKeptText } from '@/lib/work/kept-words';

import { st } from './ActivityWorkspace';
import type { ExerciseAttempt, LearnerExerciseQuestion } from './exercise';

const MAX_THOUGHT = 1000;
const ASKS = { correct: 'what went wrong, and how would you put it right?', explain: 'how do you know your answer is right?' } as const;

interface ThinkAgainProps {
  attempt: ExerciseAttempt;
  questions: readonly LearnerExerciseQuestion[];
  busy: boolean;
  onSave: (thought: string) => void;
}

export function ThinkAgain({ attempt, questions, busy, onSave }: ThinkAgainProps) {
  const [text, setText] = useKeptText(`exercise-try.${attempt.id}`, attempt.thought, busy);
  const n = questions.findIndex((q) => q.id === attempt.ask?.question) + 1;
  if (!attempt.ask || n === 0) return null;
  const changed = text.trim() !== attempt.thought;
  return (
    <View style={st.block}>
      <Type role="cardTitle">Think again</Type>
      <Field label={`Question ${n}: ${ASKS[attempt.ask.kind]}`} hint="You can leave this. It never changes your score." value={text} onChangeText={setText} multiline maxLength={MAX_THOUGHT} />
      <View style={st.actions}>
        <Button label={changed || !attempt.thought ? 'Save' : 'Saved'} variant="secondary" size="compact" disabled={!changed || busy} onPress={() => onSave(text.trim())} />
      </View>
    </View>
  );
}
