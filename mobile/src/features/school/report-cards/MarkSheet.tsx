/**
 * School admin › Report Cards' mark sheet in real builds, opened from a learner's row: enter or change their mark (out of
 * 100) and comment in the subject, starting from the mark the term's own marked work gives, or moderate a mark already in with the reason kept on record. The Go API decides
 * who may do which, and the sheet says what happened in its words.
 */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button, ErrorText } from '@/components/ui';
import { Sheet } from '@/components/ui/Sheet';
import { TypeScale } from '@/constants/maple';
import { BODY } from '@/features/portal/tokens';
import { Input } from '@/features/shared/DesignForm';
import type { components } from '@/lib/api/schema';
import { toast } from '@/lib/toast';

import { REOPENED, type ReportCardsActions, type Where } from './report-cards-api';

type Learner = components['schemas']['SchoolReportCardsPage']['learners'][number];

const MAX_MARK = 100;

const counted = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

/** What the term's marked work gives, and what that rests on; null where there is nothing to say. */
export function proposalNote(p: Learner['proposed']): string | null {
  if (!p) return null;
  const tests = p.work.filter((w) => w.kind === 'test').length;
  const rest = p.work.length - tests;
  const parts = [tests ? counted(tests, 'test') : null, rest ? counted(rest, 'other piece') : null].filter(Boolean).join(' and ');
  const waiting = p.waiting ? ` ${counted(p.waiting, 'piece')} handed in ${p.waiting === 1 ? 'is' : 'are'} not marked yet.` : '';
  if (p.mark === null) return p.work.length ? `${parts} marked this term. This level is not graded in marks, so none is proposed.${waiting}` : waiting.trim() || null;
  const only = { tests: ' No coursework is marked, so it rests on tests alone.', coursework: ' No test is marked, so it rests on coursework alone.' }[p.basis as string] ?? '';
  return `This term’s marked work gives ${p.mark}, from ${parts}.${only}${waiting}`;
}

/** A mark as typed: a number from 0 to 100, or why not. */
export function markOf(text: string): { mark: number } | { error: string } {
  const t = text.trim();
  const mark = Number(t);
  if (!t || !Number.isFinite(mark) || mark < 0 || mark > MAX_MARK) return { error: 'Enter a mark from 0 to 100.' };
  return { mark };
}

interface MarkSheetProps {
  learner: Learner;
  subject: string;
  where: Where;
  canMark: boolean;
  act: ReportCardsActions;
  onClose: () => void;
}

export function MarkSheet({ learner, subject, where, canMark, act, onClose }: MarkSheetProps) {
  const [text, setText] = useState(String(learner.mark ?? learner.proposed?.mark ?? ''));
  const [comment, setComment] = useState(learner.comment);
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState<'save' | 'moderate' | null>(null);
  const locked = learner.published;
  const hasMark = learner.mark !== null && !locked;
  const marks = canMark && !locked;
  const proposal = locked ? null : proposalNote(learner.proposed);

  // Only a comment that was changed is sent: it is the subject teacher's own, and one left alone stays as it is.
  const said = comment.trim() === learner.comment ? undefined : comment.trim();

  const send = async (kind: 'save' | 'moderate') => {
    const typed = markOf(text);
    if ('error' in typed) return setProblem(typed.error);
    if (kind === 'moderate' && !reason.trim()) return setProblem('Give the reason for the change; it is kept on record.');
    setBusy(kind);
    const r =
      kind === 'save'
        ? await act.saveMark(where, { student: learner.id, mark: typed.mark, comment: said })
        : await act.moderate(where, { student: learner.id, mark: typed.mark, reason: reason.trim() });
    setBusy(null);
    if (r.error) return setProblem(r.error);
    const ok = kind === 'save' ? `${learner.name}’s ${subject} mark is ${typed.mark}.` : `${learner.name}’s ${subject} mark moderated to ${typed.mark}. The reason is on record.`;
    toast(r.data?.reopened ? ok + REOPENED : ok);
    onClose();
  };

  return (
    <Sheet visible title={`${learner.name} · ${subject}`} onClose={onClose}>
      <View style={styles.sheet}>
        <Text style={styles.note}>
          {locked
            ? `${learner.name}’s report card for the term is published, so the marks are locked.`
            : learner.status === 'needs_review'
            ? 'Below the pass mark of 50. Moderate it with a reason, or ask the subject teacher to re-check.'
            : hasMark
              ? 'Change the mark, or moderate it with a reason kept on record.'
              : marks
                ? learner.proposed?.mark != null
                  ? 'Out of 100. Check the mark below, change it if you need to, then save it.'
                  : 'Out of 100.'
                : 'No mark yet. The class teacher or the subject’s teacher enters it; once it is in, you can moderate it here.'}
        </Text>
        {proposal ? <Text style={styles.note}>{proposal}</Text> : null}
        {marks || hasMark ? <Input label="Mark (100)" value={text} onChangeText={setText} keyboardType="numeric" placeholder="0–100" /> : null}
        {marks ? <Input label="Comment" value={comment} onChangeText={setComment} placeholder="Consistent and strong" /> : null}
        {hasMark ? <Input label="Reason for moderating" value={reason} onChangeText={setReason} placeholder="Re-marked paper 2" /> : null}
        {problem ? <ErrorText message={problem} /> : null}
        {marks ? <Button label="Save mark" icon="check" busy={busy === 'save'} onPress={() => void send('save')} /> : null}
        {hasMark ? <Button label="Moderate" icon="edit" variant={marks ? 'secondary' : 'primary'} busy={busy === 'moderate'} onPress={() => void send('moderate')} /> : null}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  sheet: { gap: 12 },
  note: { ...TypeScale.meta, color: BODY },
});
