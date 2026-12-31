/**
 * The one card under a book's pages for questions a teacher asks about them. A learner sees a single line until they
 * reach the last page a question is about; it then opens, points back to its pages, and waits until they answer or
 * leave it. The teacher's note comes from the API only with the learner's own answer, which is not marked. A teacher
 * reading the same book writes the questions here for a class of theirs.
 */
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, Field, IconButton, Type } from '@/components/ui';
import { IconSize, Maple, Radii, Space } from '@/constants/maple';
import { useIsLearnerAccount } from '@/lib/access/use-role';
import { toast } from '@/lib/toast';

import { MAX_ANSWER, pagesLabel, reached, type ReaderQuestion, stripLine } from './book-questions';
import { useReaderQuestions } from './book-questions-api';
import { ClassBookQuestions } from './ClassBookQuestions';

interface BookQuestionsProps {
  item: string;
  title: string;
  /** The class level the book is for, "" for every level. */
  level: string;
  /** The page being read, and the book's pages (0 while it loads). */
  page: number;
  pages: number;
  onGo: (page: number) => void;
}

export function BookQuestions(props: BookQuestionsProps) {
  const learner = useIsLearnerAccount();
  if (props.pages === 0) return null;
  return learner ? <ReaderQuestions item={props.item} page={props.page} onGo={props.onGo} /> : <ClassBookQuestions {...props} />;
}

type Answer = (question: number, words: string) => Promise<void>;

function About({ q, onGo }: { q: ReaderQuestion; onGo: (page: number) => void }) {
  return (
    <View style={styles.about}>
      <Type role="meta">{q.quote ? `${pagesLabel(q.from_page, q.to_page)}: “${q.quote}”` : pagesLabel(q.from_page, q.to_page)}</Type>
      <Button label="Look Back" accessibilityLabel={`Look back at page ${q.from_page}`} variant="ghost" compact onPress={() => onGo(q.from_page)} />
    </View>
  );
}

/** The question waiting for the learner. */
function Asked({ q, answer, onGo }: { q: ReaderQuestion; answer: Answer; onGo: (page: number) => void }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const send = (words: string) => {
    setBusy(true);
    answer(q.id, words)
      .catch((e: unknown) => toast(e instanceof Error ? e.message : "Couldn't keep your answer. Please try again."))
      .finally(() => setBusy(false));
  };
  return (
    <View style={styles.asked} accessibilityLiveRegion="polite">
      <About q={q} onGo={onGo} />
      <Field label={q.question} hint="Only you, your teacher and your school's leaders read this. It isn't marked." value={text} onChangeText={setText} multiline maxLength={MAX_ANSWER} />
      <View style={styles.row}>
        <Button label="Keep My Answer" compact disabled={busy || !text.trim()} onPress={() => send(text.trim())} />
        {q.skipped ? null : <Button label="Leave It" variant="ghost" compact disabled={busy} onPress={() => send('')} />}
      </View>
    </View>
  );
}

/** A question in the list: answered, with the teacher's note beside it, or still to answer. */
function Listed({ q, onAnswer, onGo }: { q: ReaderQuestion; onAnswer: () => void; onGo: (page: number) => void }) {
  return (
    <View style={styles.listed}>
      <About q={q} onGo={onGo} />
      <Type role="label">{q.question}</Type>
      {q.answer ? (
        <Type role="body">{q.answer}</Type>
      ) : (
        <View style={styles.row}>
          <Button label="Answer" accessibilityLabel={`Answer: ${q.question}`} variant="secondary" compact onPress={onAnswer} />
        </View>
      )}
      {q.note ? (
        <View style={styles.note}>
          <Type role="label">Your teacher</Type>
          <Type role="body">{q.note}</Type>
        </View>
      ) : null}
    </View>
  );
}

function ReaderQuestions({ item, page, onGo }: { item: string; page: number; onGo: (page: number) => void }) {
  const { questions, answer } = useReaderQuestions(item);
  const [before, setBefore] = useState(0);
  const [askedId, setAskedId] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  // Adjusted while rendering, once per page turned, as React advises, rather than in an effect. Someone answering
  // keeps their question while they look back through the pages.
  if (questions.length > 0 && page !== before) {
    setBefore(page);
    const met = askedId === null ? questions.find((q) => !q.answer && !q.skipped && reached(q, before, page)) : undefined;
    if (met) {
      setAskedId(met.id);
      setOpen(true);
    }
  }
  if (questions.length === 0) return null;
  const asked = questions.find((q) => q.id === askedId);
  const keep: Answer = async (id, words) => {
    await answer(id, words);
    setAskedId(null);
    // An answer is read beside the teacher's note; leaving a question gives the page back.
    if (!words) setOpen(false);
  };
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Icon name="bulb" size={IconSize.standard} color={Maple.blue} />
        <View style={styles.flex}>
          <Type role="label">{asked && open ? 'Think about what you read' : stripLine(questions, page)}</Type>
        </View>
        <IconButton icon={open ? 'chevronDown' : 'chevronUp'} label={open ? 'Close the questions' : 'Open the questions'} onPress={() => setOpen((o) => !o)} />
      </View>
      {open ? (
        <ScrollView automaticallyAdjustKeyboardInsets style={styles.body} contentContainerStyle={styles.bodyIn} keyboardShouldPersistTaps="handled">
          {asked ? <Asked key={asked.id} q={asked} answer={keep} onGo={onGo} /> : questions.map((q) => <Listed key={q.id} q={q} onAnswer={() => setAskedId(q.id)} onGo={onGo} />)}
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  card: { borderTopWidth: 1, borderTopColor: Maple.border, backgroundColor: Maple.surface },
  head: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingLeft: Space.md, paddingRight: Space.xs, paddingVertical: Space.xxs },
  body: { maxHeight: 300, flexGrow: 0 },
  bodyIn: { gap: Space.md, paddingHorizontal: Space.md, paddingBottom: Space.md },
  asked: { gap: Space.sm },
  about: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: Space.xs },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm },
  listed: { gap: Space.xs, borderTopWidth: 1, borderTopColor: Maple.border, paddingTop: Space.sm },
  note: { backgroundColor: Maple.blueSoft, borderRadius: Radii.control, padding: Space.md, gap: Space.xxs },
});
