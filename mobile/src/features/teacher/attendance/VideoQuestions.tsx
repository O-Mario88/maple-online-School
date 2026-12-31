/**
 * The questions in a class's recording, opened from the register's Recording & Chapters card: the teacher writes up
 * to six, each at a moment of the video, and reads what learners answered. They belong to this recording; when a new
 * one replaces it, the earlier questions are offered to be placed again.
 */
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, Chip, ChipRow, ErrorText, Field, Loading, Type } from '@/components/ui';
import { Sheet } from '@/components/ui/Sheet';
import { Maple, Radii, Space } from '@/constants/maple';
import { clock } from '@/features/learner/lesson/lesson-data';
import { INK } from '@/features/teacher/frame/TeacherParts';
import { toast } from '@/lib/toast';

import { s as register } from './AttendanceViews.styles';
import {
  bringOver, draftsFrom, inputFrom, KIND_CHOICES, type LessonVideoPrompts, MAX_NOTE, MAX_QUESTION, MAX_QUESTIONS, newDraft, problemWith, type QuestionDraft,
} from './video-questions';
import { useSaveVideoQuestions, useVideoQuestions } from './video-questions-api';

function Answers({ draft }: { draft: QuestionDraft }) {
  if (draft.id === undefined || (draft.replies.length === 0 && draft.left === 0)) return null;
  const left = draft.left > 0 ? ` · ${draft.left} left it` : '';
  return (
    <View style={styles.answers}>
      <Type role="label">{`${draft.replies.length} answered${left}`}</Type>
      {draft.replies.map((r) => (
        <View key={r.learner}>
          <Type role="meta">{r.name}</Type>
          <Type role="body">{r.reply}</Type>
        </View>
      ))}
    </View>
  );
}

/** A question learners have answered: its words and moment stay, so only its note is still written. */
function Held({ draft }: { draft: QuestionDraft }) {
  return (
    <View style={styles.held}>
      <Type role="meta">{`${draft.moment} · ${KIND_CHOICES.find((k) => k.value === draft.kind)?.label ?? ''}`}</Type>
      <Type role="cardTitle">{draft.prompt}</Type>
      <Type role="meta">Learners have answered this, so its words and moment stay. To ask something else, take it off and add another.</Type>
    </View>
  );
}

function Question({ n, draft, onChange, onTakeOff }: { n: number; draft: QuestionDraft; onChange: (patch: Partial<QuestionDraft>) => void; onTakeOff: () => void }) {
  return (
    <View style={styles.question} accessibilityLabel={`Question ${n}`}>
      <Type role="label">{`Question ${n}`}</Type>
      {draft.held ? (
        <Held draft={draft} />
      ) : (
        <>
          <Field label="Moment" hint="Minutes and seconds, such as 4:30." value={draft.moment} onChangeText={(moment) => onChange({ moment })} placeholder="4:30" />
          <ChipRow>
            {KIND_CHOICES.map((k) => (
              <Chip key={k.value} label={k.label} selected={draft.kind === k.value} onPress={() => onChange({ kind: k.value })} />
            ))}
          </ChipRow>
          <Field label="Question" value={draft.prompt} onChangeText={(prompt) => onChange({ prompt })} multiline maxLength={MAX_QUESTION} />
        </>
      )}
      {draft.caption ? <Type role="meta">{`Said there: “${draft.caption}”`}</Type> : null}
      {draft.moved ? <Type role="meta" tone="default">The transcript says something else there now. Check the moment, then save.</Type> : null}
      <Field label={draft.kind === 'compare' ? 'Your answer' : 'Your note'} hint={draft.kind === 'compare' ? 'Learners read it beside theirs, once they have answered.' : 'Optional. Learners read it once they have answered.'} value={draft.note} onChangeText={(note) => onChange({ note })} multiline maxLength={MAX_NOTE} />
      <Answers draft={draft} />
      <View style={styles.row}>
        <Button label="Take Off" accessibilityLabel={`Take off question ${n}`} variant="ghost" compact onPress={onTakeOff} />
      </View>
    </View>
  );
}

/** What the teacher has written but not saved, kept while the sheet is closed. */
interface Unsaved {
  recording: number;
  drafts: QuestionDraft[];
}

interface EditorProps {
  lesson: number;
  saved: LessonVideoPrompts & { recording: number };
  unsaved: Unsaved | null;
  setUnsaved: (u: Unsaved | null) => void;
  onClose: () => void;
}

function Editor({ lesson, saved, unsaved, setUnsaved, onClose }: EditorProps) {
  const drafts = unsaved?.recording === saved.recording ? unsaved.drafts : draftsFrom(saved.prompts);
  const setDrafts = (next: QuestionDraft[]) => setUnsaved({ recording: saved.recording, drafts: next });
  const save = useSaveVideoQuestions(lesson);
  const full = drafts.length >= MAX_QUESTIONS;
  const put = async () => {
    const problem = problemWith(drafts, saved.seconds) ?? (await save(inputFrom(saved.recording, drafts)));
    toast(problem ?? 'Questions saved.');
    if (problem) return;
    setUnsaved(null);
    onClose();
  };
  return (
    <>
      <Type role="bodySecondary">
        {`The video is ${clock(saved.seconds)} long. A question opens when the video reaches it, and the video pauses only when the learner starts to write. Answers aren't marked.`}
      </Type>
      {drafts.length === 0 && saved.earlier.length > 0 ? (
        <View style={styles.answers}>
          <Type role="body">{`The recording before this one had ${saved.earlier.length === 1 ? 'a question' : `${saved.earlier.length} questions`}. The moments may not match this video, so check each one.`}</Type>
          <View style={styles.row}>
            <Button label="Bring Them Over" variant="secondary" compact onPress={() => setDrafts(bringOver(saved.earlier))} />
          </View>
        </View>
      ) : null}
      {drafts.map((d, i) => (
        <Question
          key={d.key}
          n={i + 1}
          draft={d}
          onChange={(patch) => setDrafts(drafts.map((x) => (x.key === d.key ? { ...x, ...patch } : x)))}
          onTakeOff={() => setDrafts(drafts.filter((x) => x.key !== d.key))}
        />
      ))}
      <View style={styles.row}>
        <Button label="Add a Question" icon="plus" variant="secondary" compact disabled={full} onPress={() => setDrafts([...drafts, newDraft()])} />
        <Button label="Save Questions" compact onPress={put} />
      </View>
    </>
  );
}

function Contents({ lesson, ...rest }: Omit<EditorProps, 'saved'>) {
  const q = useVideoQuestions(lesson);
  if (q.isPending) return <Loading label="Loading the questions" />;
  if (q.isError || !q.data) {
    return (
      <>
        <ErrorText message="Could not load the questions." />
        <Button label="Try again" variant="secondary" onPress={() => void q.refetch()} />
      </>
    );
  }
  const { recording } = q.data;
  if (recording === null) return <Type role="bodySecondary">Questions go in once this class has a recording.</Type>;
  return <Editor lesson={lesson} saved={{ ...q.data, recording }} {...rest} />;
}

export function VideoQuestions({ lesson }: { lesson: number }) {
  const [open, setOpen] = useState(false);
  const [unsaved, setUnsaved] = useState<Unsaved | null>(null);
  return (
    <>
      <Pressable style={[register.outlineBtn, styles.open]} accessibilityRole="button" onPress={() => setOpen(true)}>
        <Icon name="bulb" size={13} color={INK} />
        <Text style={register.outlineBtnText}>Questions in This Video</Text>
      </Pressable>
      <Sheet visible={open} title="Questions in this video" onClose={() => setOpen(false)}>
        {open ? <Contents lesson={lesson} unsaved={unsaved} setUnsaved={setUnsaved} onClose={() => setOpen(false)} /> : null}
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  open: { justifyContent: 'center', marginTop: Space.sm },
  question: { gap: Space.sm, borderTopWidth: 1, borderTopColor: Maple.border, paddingTop: Space.md },
  held: { gap: Space.xxs },
  answers: { backgroundColor: Maple.subtle, borderRadius: Radii.control, padding: Space.md, gap: Space.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm },
});
