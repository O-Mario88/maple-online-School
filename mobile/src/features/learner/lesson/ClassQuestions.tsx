/**
 * What the teacher asks the live class, on the lesson's page, so a learner can answer whatever room the class meets in
 * and on a slow connection: it is text only. Each learner answers for themselves. What the class chose or wrote shows
 * once the teacher closes the question, and never with a name. Nothing here is marked.
 */
import { type ReactNode, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Badge, Button, Field, Type } from '@/components/ui';
import { ControlHeight, IconSize, Maple, Radii, Space } from '@/constants/maple';
import { useSecondsLeft } from '@/lib/countdown';
import { toast } from '@/lib/toast';

import { type ClassAnswer, type ClassQuestion, useAnswerClass, useClassQuestions } from './class-questions-api';
import { Panel, PanelTitle } from './LessonParts';

const MAX_ANSWER = 1000;
const LETTERS = 'ABCD';
const KIND: Readonly<Record<ClassQuestion['kind'], { title: string; hint: string }>> = {
  vote: { title: 'Class vote', hint: '' },
  compare: { title: 'Solve and compare', hint: 'Your teacher may show your solution to the class, without your name.' },
  exit: { title: 'Before you go', hint: "Only your teacher and your school's leaders read this. It isn't marked." },
};

type Send = (answer: ClassAnswer) => Promise<void>;

/** Sends one answer at a time and says when it couldn't. */
function useSend(answer: Send) {
  const [busy, setBusy] = useState(false);
  const send = async (a: ClassAnswer): Promise<boolean> => {
    setBusy(true);
    try {
      await answer(a);
      return true;
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't send your answer. Please try again.");
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, send };
}

function Vote({ q, answer }: { q: ClassQuestion; answer: Send }) {
  const { busy, send } = useSend(answer);
  return (
    <>
      <Type role="label">{q.question}</Type>
      <View accessibilityRole="radiogroup" accessibilityLabel={q.question} style={styles.options}>
        {q.options.map((option, i) => {
          const mine = q.mine?.choice === i;
          return (
            <Pressable
              key={option}
              accessibilityRole="radio"
              accessibilityState={{ checked: mine, disabled: busy }}
              accessibilityLabel={option}
              disabled={busy}
              onPress={() => void send({ choice: i })}
              style={[styles.option, mine && styles.optionMine]}>
              <Type role="label">{LETTERS[i]}</Type>
              <View style={styles.flex}>
                <Type role="body">{option}</Type>
              </View>
              {mine ? <Icon name="check" size={IconSize.inline} color={Maple.blue} /> : null}
            </Pressable>
          );
        })}
      </View>
      <Type role="meta">{q.mine ? 'Your vote is in. You can change it until your teacher closes the vote.' : 'What the class chose shows once the vote closes.'}</Type>
    </>
  );
}

function Write({ q, answer }: { q: ClassQuestion; answer: Send }) {
  const [text, setText] = useState(q.mine?.text ?? '');
  const [writing, setWriting] = useState(q.mine === null);
  const { busy, send } = useSend(answer);
  if (!writing) {
    return (
      <>
        <Type role="label">{q.question}</Type>
        <Type role="body">{q.mine?.text ?? ''}</Type>
        <View style={styles.row}>
          <Button label="Change My Answer" variant="secondary" compact onPress={() => setWriting(true)} />
        </View>
      </>
    );
  }
  return (
    <>
      <Field label={q.question} hint={KIND[q.kind].hint} value={text} onChangeText={setText} multiline short maxLength={MAX_ANSWER} />
      <View style={styles.row}>
        <Button label="Send My Answer" compact disabled={busy || !text.trim()} onPress={() => void send({ text: text.trim() }).then((sent) => sent && setWriting(false))} />
      </View>
    </>
  );
}

function Open({ q, since, answer }: { q: ClassQuestion; since: number; answer: Send }) {
  const left = useSecondsLeft(q.kind === 'exit' ? null : q.closes_in, since);
  return (
    <View style={styles.open} accessibilityLiveRegion="polite">
      <View style={styles.kind}>
        <Type role="meta">{KIND[q.kind].title}</Type>
        {left === null ? null : <Badge label={left > 0 ? `${left} seconds left` : 'Closing now'} tone="warning" />}
      </View>
      {q.kind === 'vote' ? <Vote q={q} answer={answer} /> : <Write q={q} answer={answer} />}
    </View>
  );
}

/** How the class voted: each option filled by its share, the right one and the learner's own marked. */
function Votes({ q }: { q: ClassQuestion }) {
  const all = (q.totals ?? []).reduce((a, b) => a + b, 0);
  return (
    <View style={styles.options}>
      {q.options.map((option, i) => {
        const votes = q.totals?.[i];
        const right = q.correct === i;
        return (
          <View key={option} style={[styles.result, right && styles.resultRight]}>
            {votes === undefined ? null : <View style={[styles.fill, right && styles.fillRight, { width: `${all ? (votes / all) * 100 : 0}%` }]} />}
            <View style={[styles.flex, styles.chosen]}>
              <Type role="bodySecondary" tone="default">{`${LETTERS[i]}. ${option}`}</Type>
              {right ? <Badge label="Right answer" tone="good" /> : null}
              {q.mine?.choice === i ? <Badge label="Your vote" /> : null}
            </View>
            {votes === undefined ? null : <Type role="label">{`${votes} of ${all}`}</Type>}
          </View>
        );
      })}
      {q.totals === null ? <Type role="meta">Too few of the class voted to show how.</Type> : null}
    </View>
  );
}

function Closed({ q }: { q: ClassQuestion }) {
  return (
    <View style={styles.closed}>
      <Type role="meta">{KIND[q.kind].title}</Type>
      <Type role="label">{q.question}</Type>
      {q.kind === 'vote' ? <Votes q={q} /> : <Type role="bodySecondary" tone="default">{q.mine ? `You wrote: ${q.mine.text}` : "You didn't answer this one."}</Type>}
      {q.solutions.length > 0 ? (
        <>
          <Type role="meta">{q.solutions.length === 1 ? 'A solution from the class' : 'Solutions from the class. What is the same, and what is different?'}</Type>
          {q.solutions.map((solution, i) => (
            <View key={`${i}-${solution}`} style={styles.solution}>
              <Type role="label">{`Solution ${i + 1}`}</Type>
              <Type role="bodySecondary" tone="default">{solution}</Type>
            </View>
          ))}
        </>
      ) : null}
    </View>
  );
}

/** What the class has now goes where a timed vote is seen in time; what it was asked before goes beside the lesson (below it on a phone). */
export interface ClassPanels {
  now: ReactNode;
  before: ReactNode;
}

/** `start` is when the lesson's live class begins, if it has one to come. Both are empty until the teacher asks something. */
export function useClassPanels(lesson: number, start: string | null): ClassPanels {
  const asked = useClassQuestions(lesson, start);
  const answer = useAnswerClass(lesson);
  // The class is waiting on a vote or a problem; the end task can come after it.
  const all = (asked.data ?? []).filter((q) => q.open);
  const open = [...all.filter((q) => q.kind !== 'exit'), ...all.filter((q) => q.kind === 'exit')];
  const closed = (asked.data ?? []).filter((q) => !q.open);
  return {
    now: open.length > 0 ? (
      <Panel>
        <PanelTitle icon="live" title="From your live class" />
        {open.map((q) => (
          <Open key={q.id} q={q} since={asked.dataUpdatedAt} answer={(a) => answer(q.id, a)} />
        ))}
      </Panel>
    ) : null,
    before: closed.length > 0 ? (
      <Panel>
        <PanelTitle icon="live" title="What your class was asked" />
        {closed.map((q) => (
          <Closed key={q.id} q={q} />
        ))}
      </Panel>
    ) : null,
  };
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  open: { gap: Space.sm, borderTopWidth: 1, borderTopColor: Maple.border, paddingTop: Space.md },
  kind: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  options: { gap: Space.xs },
  option: {
    flexDirection: 'row', alignItems: 'center', gap: Space.md, minHeight: ControlHeight.touch, paddingHorizontal: Space.md, paddingVertical: Space.sm,
    backgroundColor: Maple.surface, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border,
  },
  optionMine: { borderColor: Maple.blue, backgroundColor: Maple.blueSoft },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm },
  closed: { gap: Space.sm, borderTopWidth: 1, borderTopColor: Maple.border, paddingTop: Space.md },
  result: {
    flexDirection: 'row', alignItems: 'center', gap: Space.xs, minHeight: ControlHeight.compact, paddingHorizontal: Space.sm, paddingVertical: Space.xs,
    borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, overflow: 'hidden',
  },
  chosen: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: Space.sm, rowGap: Space.xxs },
  resultRight: { borderColor: Maple.success },
  fill: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: Maple.blueSelected },
  fillRight: { backgroundColor: Maple.successSoft },
  solution: { backgroundColor: Maple.blueSoft, borderRadius: Radii.control, paddingHorizontal: Space.md, paddingVertical: Space.sm, gap: Space.xxs },
});
