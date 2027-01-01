/** Sending a hand-in back for changes (Edwin approved this box on 30 December 2026), and what the page says of work that went back. */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Badge, Type } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { PageButton, TextBox } from '@/features/learner/activity/parts';
import { Drawer, Problem } from '@/features/teacher/marking/marking-parts';
import { MomentBox } from '@/features/teacher/squads/MomentBox';
import { closesUsually, dayLabel, type Moment, momentIso, momentLabel, momentOf } from '@/features/teacher/squads/squad-sessions';
import { schoolDay } from '@/lib/format/dates';

import { firstName, type GradingSubmission, type ReturnedWork } from './grading-data';
import { HandInWork } from './HandInWork';

export const RETURN_NOTE_MAX = 1000;

export interface ReturnRequest {
  readonly note: string;
  readonly handInBy: string;
}

interface ReturnBoxProps {
  readonly work: GradingSubmission;
  readonly title: string;
  readonly onClose: () => void;
  /** Rejects with the server's reason. */
  readonly onReturn: (request: ReturnRequest) => Promise<void>;
}

/** Six in the evening of the day after `now`, as a squad's answers usually close. */
const usualTime = (now: Date): Moment => closesUsually({ day: schoolDay(now), time: '' });

export function ReturnBox({ work, title, onClose, onReturn }: ReturnBoxProps) {
  const [now] = useState(() => new Date());
  const [note, setNote] = useState('');
  const [by, setBy] = useState(() => usualTime(now));
  const [error, setError] = useState<string | null>(null);
  const name = firstName(work.studentName);
  const gone = Date.parse(momentIso(by)) <= now.getTime();
  const send = () => {
    setError(null);
    return onReturn({ note: note.trim(), handInBy: momentIso(by) })
      .then(onClose)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Could not return this work. Try again.'));
  };
  return (
    <Drawer visible title="Return for changes" onClose={onClose}>
      <View style={ui.between}>
        <View style={ui.grow}>
          <Text style={ui.strong}>{work.studentName}</Text>
          <Text style={ui.quiet}>{title}</Text>
        </View>
        <Badge label="No mark yet" tone="neutral" />
      </View>
      <TextBox tall label="What to change" value={note} onChangeText={setNote} maxLength={RETURN_NOTE_MAX} />
      <MomentBox year label="Hand in again by" value={by} min={schoolDay(now)} onChange={setBy} />
      {gone ? <Text style={ui.quiet}>Choose a time that is still to come.</Text> : null}
      <View style={styles.note}>
        <Text style={styles.noteText}>{`Returning gives no mark and is never counted as a fail. ${name}’s first answer is kept beside the new one.`}</Text>
      </View>
      <Problem says={error} />
      <PageButton block icon="undo" label={`Return to ${name}`} disabled={!note.trim() || gone} onPress={send} />
    </Drawer>
  );
}

/** What stands on the paper while its learner has it back. */
export function WithLearnerNote({ work, name }: { work: ReturnedWork; name: string }) {
  return (
    <View style={styles.note} accessibilityLiveRegion="polite">
      <Text style={styles.noteText}>{`Returned ${dayLabel(momentOf(work.returnedAt).day)}. ${firstName(name)} has until ${momentLabel(momentOf(work.handInBy))} to hand it in again.`}</Text>
      <Text style={styles.noteText}>{`You asked: ${work.note}`}</Text>
    </View>
  );
}

const nameOf = (i: number): string => (i === 0 ? 'First answer' : `Answer ${i + 1}`);

/** The answers handed in before the one on the page, each with what the teacher asked to be changed. */
export function EarlierAnswers({ answers, name, title }: { answers: readonly ReturnedWork[]; name: string; title: string }) {
  return answers.map((r, i) => (
    <View key={r.id} style={styles.earlier}>
      <Type role="label">{`${nameOf(i)}${r.handedInAt ? `, handed in ${dayLabel(momentOf(r.handedInAt).day)}` : ''}`}</Type>
      <Type role="meta">{`You asked: ${r.note}`}</Type>
      {r.handIn ? <HandInWork work={r.handIn} name={name} title={title} /> : <Type role="body">{r.answerText || 'No written answer was included.'}</Type>}
    </View>
  ));
}

const styles = StyleSheet.create({
  note: { padding: Space.sm, gap: Space.xxs, borderRadius: Radii.controlLarge, backgroundColor: Maple.blueSelected },
  noteText: { ...TypeScale.bodySecondary, color: Maple.body },
  earlier: { gap: Space.xs, paddingTop: Space.sm, borderTopWidth: 1, borderTopColor: Maple.border },
});
