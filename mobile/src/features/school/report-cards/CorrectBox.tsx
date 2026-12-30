/**
 * Correct a mark on a published report card, for the head teacher or deputy: the right mark and why, what it does to the
 * card, and the card published again as its next edition. The one it replaces is kept.
 */
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { PageButton, TextBox } from '@/features/learner/activity/parts';
import { StatePill } from '@/features/school/academics/StructureParts';
import { Drawer, Problem } from '@/features/teacher/marking/marking-parts';
import type { components } from '@/lib/api/schema';
import { toast } from '@/lib/toast';

import { markOf } from './MarkSheet';
import type { Corrected, ReportCardsActions, Where } from './report-cards-api';

type Learner = components['schemas']['SchoolReportCardsPage']['learners'][number];

/** How long after the last key the card is worked out again. */
const TYPING_MS = 400;
const MAX_REASON = 500;

interface Props {
  readonly learner: Learner;
  readonly subject: string;
  readonly term: string;
  readonly where: Where;
  readonly act: ReportCardsActions;
  readonly onClose: () => void;
}

/** What publishing the corrected card does; the edition and place once Maple has worked them out. */
export function correctionNote(name: string, preview: Corrected | null): string {
  const first = name.split(' ')[0];
  const edition = preview ? `edition ${preview.edition}` : 'a new edition';
  let place = '';
  if (preview) place = preview.position === preview.position_was ? `; ${first}’s place stays ${preview.position}` : `; ${first}’s place changes from ${preview.position_was} to ${preview.position}`;
  return `Maple signs ${edition} and tells ${first}’s parents. The old card is kept, and anyone who checks it sees that it was replaced. Classmates’ cards stay as they are${place}.`;
}

export function CorrectBox({ learner, subject, term, where, act, onClose }: Props) {
  const [text, setText] = useState('');
  const [reason, setReason] = useState('');
  const [preview, setPreview] = useState<{ mark: number; card: Corrected } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const typed = markOf(text);
  const mark = 'mark' in typed && typed.mark !== learner.mark ? typed.mark : null;
  const { previewCorrection } = act;
  const { term: termId, class: classId, subject: subjectId } = where;
  useEffect(() => {
    if (mark === null) return;
    let here = true;
    const wait = setTimeout(() => {
      void previewCorrection({ term: termId, class: classId, subject: subjectId }, { student: learner.id, mark }).then((r) => {
        if (!here) return;
        if (r.data) setPreview({ mark, card: r.data });
        setProblem(r.error ?? null);
      });
    }, TYPING_MS);
    return () => {
      here = false;
      clearTimeout(wait);
    };
  }, [mark, previewCorrection, termId, classId, subjectId, learner.id]);
  const card = preview && preview.mark === mark ? preview.card : null;
  const publish = async () => {
    if ('error' in typed) return setProblem(typed.error);
    if (mark === null) return setProblem('The published card already says this.');
    if (!reason.trim()) return setProblem('Say why it is being corrected; the reason is kept with the old card.');
    const r = await act.correct(where, { student: learner.id, mark, reason: reason.trim() });
    if (r.error || !r.data) return setProblem(r.error ?? 'That didn’t go through. Please try again.');
    toast(`${learner.name}’s report card is corrected and published as edition ${r.data.edition}. Their parents are told.`);
    onClose();
  };
  const change = (set: (t: string) => void) => (t: string) => {
    set(t);
    setProblem(null);
  };
  return (
    <Drawer visible title="Correct a published mark" onClose={onClose}>
      <View style={st.who}>
        <View style={st.grow}>
          <Text style={st.name}>{learner.name}</Text>
          <Text style={st.text}>{[subject, term, card ? `edition ${card.edition - 1}` : ''].filter(Boolean).join(' · ')}</Text>
        </View>
        <StatePill label="Published" tone="green" />
      </View>
      <View style={st.marks}>
        <View style={st.grow}>
          <TextBox label="Mark on the card" value={String(learner.mark ?? '')} editable={false} />
        </View>
        <View style={st.grow}>
          <TextBox label="Correct mark" value={text} onChangeText={change(setText)} keyboardType="numeric" placeholder="0–100" />
        </View>
      </View>
      <TextBox label="Why it is being corrected" value={reason} onChangeText={change(setReason)} tall maxLength={MAX_REASON} />
      <View style={st.note}>
        <Text style={st.text}>{correctionNote(learner.name, card)}</Text>
      </View>
      <Problem says={problem} />
      <PageButton label="Publish the corrected card" block onPress={publish} />
    </Drawer>
  );
}

const st = StyleSheet.create({
  who: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  grow: { flex: 1, minWidth: 0 },
  name: { ...TypeScale.body, fontWeight: '700', color: Maple.navy },
  text: { ...TypeScale.bodySecondary, color: Maple.body },
  marks: { flexDirection: 'row', gap: Space.sm },
  note: { padding: Space.sm, borderRadius: Radii.controlLarge, backgroundColor: Maple.blueSoft },
});
