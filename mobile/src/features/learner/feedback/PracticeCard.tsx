/** The practice the teacher set with the mark: a question at a time with its reason, then the result, kept on Maple. */
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { WorkButton } from '@/features/learner/work/WorkButton';
import { card } from '@/features/learner/work/work-style';

import type { MarkedActions, Practice, PracticeResult, Question } from './marked';
import { Words } from './Words';

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

/** One choice, coloured once the question is answered: the right one green, a wrong pick red. */
function Option({ text, letter, right, picked, shown, onPick }: { text: string; letter: string; right: boolean; picked: boolean; shown: boolean; onPick: () => void }) {
  const good = shown && right;
  const bad = shown && picked && !right;
  return (
    <Pressable
      style={[styles.option, picked && styles.picked, good && styles.good, bad && styles.bad]}
      onPress={onPick}
      disabled={shown}
      accessibilityRole="radio"
      accessibilityState={{ checked: picked, disabled: shown }}
      accessibilityLabel={`${text}${good ? ', the right answer' : bad ? ', not right' : ''}`}>
      <Text style={styles.letter}>{letter}</Text>
      <Text style={[card.name, card.grow]}>{text}</Text>
      {good || bad ? <Icon name={good ? 'check' : 'close'} size={18} color={good ? Maple.successText : Maple.errorText} /> : null}
    </Pressable>
  );
}

function Asked({ q, n, pick, shown, onPick }: { q: Question; n: number; pick: number | undefined; shown: boolean; onPick: (i: number) => void }) {
  const right = pick === q.answer;
  return (
    <View style={styles.asked}>
      <Text style={styles.question}>{`${n}. ${q.text}`}</Text>
      <View style={styles.options} accessibilityRole="radiogroup" accessibilityLabel={q.text}>
        {q.options.map((o, i) => (
          <Option key={o} text={o} letter={LETTERS[i]} right={i === q.answer} picked={i === pick} shown={shown} onPick={() => onPick(i)} />
        ))}
      </View>
      {shown ? (
        <View style={[card.note, right ? styles.noteGood : styles.noteBad]} accessibilityLiveRegion="polite">
          <Text style={card.name}>{right ? 'That’s right' : 'Not quite'}</Text>
          <Words text={q.explanation} style={card.text} />
        </View>
      ) : null}
    </View>
  );
}

function Result({ practice, result, onAgain }: { practice: Practice; result: PracticeResult; onAgain: () => void }) {
  const again = practice.questions.filter((q, i) => result.picks[i] !== q.answer).map((q) => q.group);
  const topics = [...new Set(again)].filter(Boolean);
  return (
    <>
      <View style={styles.done}>
        <Text style={styles.score}>{`${result.correct} of ${result.total} right`}</Text>
        <Text style={card.text}>{topics.length > 0 ? `Look again at: ${topics.join(', ')}. Your assignment’s mark stays the same.` : 'You have this one. Your assignment’s mark stays the same.'}</Text>
        <WorkButton label="Try again" icon="restart" onPress={onAgain} />
      </View>
      {practice.questions.map((q, i) => (
        <View key={q.text} style={[card.line, styles.review]}>
          <Asked q={q} n={i + 1} pick={result.picks[i]} shown onPick={() => undefined} />
        </View>
      ))}
    </>
  );
}

function Quiz({ practice, practise, onDone }: { practice: Practice; practise: MarkedActions['practise']; onDone: () => void }) {
  const [picks, setPicks] = useState<number[]>([]);
  const [at, setAt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState('');
  const { questions } = practice;
  const pick = picks[at];
  const last = at === questions.length - 1;
  const finish = async () => {
    setSaving(true);
    setProblem('');
    try {
      await practise(picks);
      onDone();
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'Could not save your practice.');
      setSaving(false);
    }
  };
  return (
    <>
      <View style={styles.steps} accessibilityRole="progressbar" accessibilityLabel={`Question ${at + 1} of ${questions.length}`} accessibilityValue={{ min: 0, max: questions.length, now: picks.length }}>
        {questions.map((q, i) => (
          <View key={q.text} style={[styles.step, i < picks.length && styles.stepDone]} />
        ))}
      </View>
      <Asked q={questions[at]} n={at + 1} pick={pick} shown={pick !== undefined} onPick={(i) => setPicks((p) => [...p, i])} />
      {problem ? (
        <Text style={styles.problem} accessibilityLiveRegion="polite">
          {problem}
        </Text>
      ) : null}
      <View style={styles.next}>
        <Text style={card.quiet}>{`Question ${at + 1} of ${questions.length}`}</Text>
        <WorkButton label={last ? 'See my result' : 'Next question'} disabled={pick === undefined} busy={saving} onPress={() => (last ? void finish() : setAt(at + 1))} />
      </View>
    </>
  );
}

export function PracticeCard({ practice, practise }: { practice: Practice | null; practise: MarkedActions['practise'] }) {
  const [trying, setTrying] = useState(false);
  if (!practice)
    return (
      <View style={styles.card}>
        <Text style={styles.title} accessibilityRole="header">
          Remedial practice
        </Text>
        <Text style={card.text}>Your teacher set no practice with this assignment.</Text>
      </View>
    );
  const showResult = practice.result && !trying;
  return (
    <View style={styles.card}>
      <Text style={styles.title} accessibilityRole="header">{`Remedial practice: ${practice.topic}`}</Text>
      {showResult && practice.result ? <Result practice={practice} result={practice.result} onAgain={() => setTrying(true)} /> : <Quiz practice={practice} practise={practise} onDone={() => setTrying(false)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { width: '100%', maxWidth: 860, alignSelf: 'center', gap: Space.md, padding: Space.lg, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  title: { ...TypeScale.sectionTitle, color: Maple.navy },
  steps: { flexDirection: 'row', gap: Space.xs },
  step: { flex: 1, height: 6, borderRadius: Radii.pill, backgroundColor: Maple.blueSelected },
  stepDone: { backgroundColor: Maple.blue },
  asked: { gap: Space.sm },
  question: { ...TypeScale.cardTitle, color: Maple.navy },
  options: { gap: Space.xs },
  option: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 44, paddingHorizontal: Space.sm, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  picked: { borderColor: Maple.blue },
  good: { borderColor: Maple.success, backgroundColor: Maple.successSoft },
  bad: { borderColor: Maple.error, backgroundColor: Maple.errorSoft },
  letter: { ...TypeScale.label, width: 20, fontWeight: '700', color: Maple.blue },
  noteGood: { backgroundColor: Maple.successSoft },
  noteBad: { backgroundColor: Maple.goldTint },
  next: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  problem: { ...TypeScale.meta, color: Maple.errorText },
  done: { alignItems: 'flex-start', gap: Space.xs },
  score: { ...TypeScale.kpi, color: Maple.navy },
  review: { paddingTop: Space.md },
});
