/**
 * A teacher's side of the questions card: from the book they are reading, they pick a class of theirs and write
 * questions about its pages, and read what learners answered. When the book's file is replaced, each question waits,
 * unasked, until they say they have checked its pages.
 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, Chip, ChipRow, ErrorText, Field, Loading, Type } from '@/components/ui';
import { Sheet } from '@/components/ui/Sheet';
import { IconSize, Maple, Radii, Space } from '@/constants/maple';
import { useMe } from '@/lib/auth/auth-context';
import { shelfLevel } from '@/lib/library/hub-from-api';
import { useClasses } from '@/lib/school/queries';
import type { Class } from '@/lib/school/types';
import { toast } from '@/lib/toast';

import {
  type BookQuestionDraft, type BookQuestions, draftsFrom, inputFrom, MAX_BOOK_QUESTIONS, MAX_NOTE, MAX_QUESTION, MAX_QUOTE, newDraft, pagesOf, problemWith,
} from './book-questions';
import { useClassQuestions, useSaveClassQuestions } from './book-questions-api';

function Answers({ draft }: { draft: BookQuestionDraft }) {
  if (draft.answers.length === 0 && draft.left === 0) return null;
  return (
    <View style={styles.soft}>
      <Type role="label">{`${draft.answers.length} answered${draft.left > 0 ? ` · ${draft.left} left it` : ''}`}</Type>
      {draft.answers.map((a) => (
        <View key={a.learner}>
          <Type role="meta">{a.name}</Type>
          <Type role="body">{a.answer}</Type>
        </View>
      ))}
    </View>
  );
}

interface QuestionProps {
  n: number;
  draft: BookQuestionDraft;
  onChange: (patch: Partial<BookQuestionDraft>) => void;
  onTakeOff: () => void;
  onLook: (page: number) => void;
}

function Question({ n, draft, onChange, onTakeOff, onLook }: QuestionProps) {
  const at = pagesOf(draft.pages);
  return (
    <View style={styles.question} accessibilityLabel={`Question ${n}`}>
      <Type role="label">{`Question ${n}`}</Type>
      {draft.toCheck ? (
        <View style={styles.soft}>
          <Type role="body">{draft.checked ? 'Checked. Learners are asked it again once you save.' : 'This book has a newer file, so learners aren’t asked this until you have checked its pages.'}</Type>
          <View style={styles.row}>
            {at ? <Button label={`Open Page ${at.from}`} variant="ghost" compact onPress={() => onLook(at.from)} /> : null}
            {draft.checked ? null : <Button label="The Pages Are Right" accessibilityLabel={`The pages of question ${n} are right`} variant="secondary" compact onPress={() => onChange({ checked: true })} />}
          </View>
        </View>
      ) : null}
      <Field label="Pages" hint="One page, or the first and last, such as 12-14. The question opens at the last one." value={draft.pages} onChangeText={(pages) => onChange({ pages })} />
      <Field label="Words on the page" hint="Optional. A few words that help learners find the place." value={draft.quote} onChangeText={(quote) => onChange({ quote })} maxLength={MAX_QUOTE} />
      {draft.held ? (
        <View style={styles.held}>
          <Type role="cardTitle">{draft.question}</Type>
          <Type role="meta">Learners have answered this, so its words stay. To ask something else, take it off and add another.</Type>
        </View>
      ) : (
        <Field label="Question" value={draft.question} onChangeText={(question) => onChange({ question })} multiline maxLength={MAX_QUESTION} />
      )}
      <Field label="Your note" hint="Optional. Learners read it once they have answered." value={draft.note} onChangeText={(note) => onChange({ note })} multiline maxLength={MAX_NOTE} />
      <Answers draft={draft} />
      <View style={styles.row}>
        <Button label="Take Off" accessibilityLabel={`Take off question ${n}`} variant="ghost" compact onPress={onTakeOff} />
      </View>
    </View>
  );
}

/** What the teacher has written for a class but not saved, kept while they look at the pages. */
interface Unsaved {
  klass: number;
  edition: string;
  drafts: BookQuestionDraft[];
}

interface EditorProps {
  item: string;
  klass: number;
  page: number;
  pages: number;
  unsaved: Unsaved | null;
  setUnsaved: (u: Unsaved | null) => void;
  onLook: (page: number) => void;
}

function Editor({ item, klass, page, pages, saved, unsaved, setUnsaved, onLook }: EditorProps & { saved: BookQuestions }) {
  const save = useSaveClassQuestions(item, klass);
  const drafts = unsaved?.klass === klass && unsaved.edition === saved.edition ? unsaved.drafts : draftsFrom(saved.questions);
  const setDrafts = (next: BookQuestionDraft[]) => setUnsaved({ klass, edition: saved.edition, drafts: next });
  const put = async () => {
    const problem = problemWith(drafts, pages) ?? (await save(inputFrom(saved.edition, drafts)));
    toast(problem ?? 'Questions saved.');
    if (!problem) setUnsaved(null);
  };
  return (
    <>
      {drafts.length === 0 ? <Type role="bodySecondary">No questions for this class yet. A new one starts at the page you are on.</Type> : null}
      {drafts.map((d, i) => (
        <Question
          key={d.key}
          n={i + 1}
          draft={d}
          onChange={(patch) => setDrafts(drafts.map((x) => (x.key === d.key ? { ...x, ...patch } : x)))}
          onTakeOff={() => setDrafts(drafts.filter((x) => x.key !== d.key))}
          onLook={onLook}
        />
      ))}
      <View style={styles.row}>
        <Button label="Add a Question" icon="plus" variant="secondary" compact disabled={drafts.length >= MAX_BOOK_QUESTIONS} onPress={() => setDrafts([...drafts, newDraft(page)])} />
        <Button label="Save Questions" compact onPress={put} />
      </View>
    </>
  );
}

function ForClass(props: EditorProps) {
  const q = useClassQuestions(props.item, props.klass);
  if (q.isPending) return <Loading label="Loading the questions" />;
  if (!q.data) return <ErrorText message={q.error?.message ?? 'Could not load the questions.'} />;
  return <Editor {...props} saved={q.data} />;
}

interface ClassBookQuestionsProps {
  item: string;
  title: string;
  level: string;
  page: number;
  pages: number;
  onGo: (page: number) => void;
}

export function ClassBookQuestions({ item, title, level, page, pages, onGo }: ClassBookQuestionsProps) {
  const me = useMe().data?.id;
  const mine: Class[] = (useClasses().data ?? []).filter((c) => c.teacher === me);
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);
  const [unsaved, setUnsaved] = useState<Unsaved | null>(null);
  // Only someone who teaches a class has anyone to ask.
  if (mine.length === 0) return null;
  // A Senior 1 book is most likely for a Senior 1 class.
  const klass = picked ?? (mine.find((c) => shelfLevel(c.class_level_name) === level) ?? mine[0]).id;
  const look = (to: number) => {
    setOpen(false);
    onGo(to);
  };
  return (
    <View style={styles.card}>
      <Icon name="bulb" size={IconSize.standard} color={Maple.blue} />
      <View style={styles.flex}>
        <Type role="label">Ask a class of yours about these pages</Type>
      </View>
      <Button label="Class Questions" variant="secondary" compact onPress={() => setOpen(true)} />
      <Sheet visible={open} title="Questions in this book" onClose={() => setOpen(false)}>
        {open ? (
          <>
            <Type role="bodySecondary">{`A question opens in ${title} when a learner reaches the last of its pages. Answers aren't marked, and only you and your school's leaders read them.`}</Type>
            <ChipRow>
              {mine.map((c) => (
                <Chip key={c.id} label={`${c.title}, ${c.class_level_name}`} selected={c.id === klass} onPress={() => setPicked(c.id)} />
              ))}
            </ChipRow>
            <ForClass key={klass} item={item} klass={klass} page={page} pages={pages} unsaved={unsaved} setUnsaved={setUnsaved} onLook={look} />
          </>
        ) : null}
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  card: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, paddingHorizontal: Space.md, paddingVertical: Space.xs, borderTopWidth: 1, borderTopColor: Maple.border, backgroundColor: Maple.surface },
  question: { gap: Space.sm, borderTopWidth: 1, borderTopColor: Maple.border, paddingTop: Space.md },
  held: { gap: Space.xxs },
  soft: { backgroundColor: Maple.subtle, borderRadius: Radii.control, padding: Space.md, gap: Space.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm },
});
