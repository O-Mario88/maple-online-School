/**
 * Marking a learner's set past paper: each written answer against its marking guide, beside the paper's total. Maple
 * has marked the multiple choice. Nobody but the teacher sees a mark until the result is sent.
 */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { Badge, Button, ErrorText, Field, Loading, Tap, Type, useShell } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { Panel } from '@/features/learner/home/DashboardKit';
import { dayLabel, momentOf } from '@/features/teacher/squads/squad-sessions';
import { API_URL } from '@/lib/api/client';
import { designClock } from '@/lib/format/dates';
import { toast } from '@/lib/toast';

import { firstName, type GradingSubmission } from './grading-data';
import { useMarkAnswer, usePaperSheet, useSendPaper } from './paper-api';
import { type Awards, awardSays, firstAnswer, isBlank, isMarked, isWhole, moved, nextAnswer, openingAwards, type PaperAnswer, type PaperSheet, scoreOf, sendState, sharesSay, toMarkSays } from './paper-marks';

type Work = Pick<GradingSubmission, 'id' | 'studentName' | 'submittedAt'>;

const FIGURE_HEIGHT = 200;
const TOTAL_WIDTH = 330;

const handedIn = (at: string | null): string => (at ? ` · handed in ${dayLabel(momentOf(at).day)}, ${designClock(at)}` : '');

function Chips({ sheet, open, onOpen }: { sheet: PaperSheet; open: number; onOpen: (n: number) => void }) {
  return (
    <View style={styles.chips} accessibilityRole="tablist" accessibilityLabel="Written answers">
      {sheet.answers.map((a) => {
        const on = a.n === open;
        return (
          <Tap key={a.n} role="tab" selected={on} label={`Question ${a.n}, ${isBlank(a) ? 'left blank' : isMarked(a) ? 'marked' : 'to mark'}`} onPress={() => onOpen(a.n)} style={[styles.chip, on && styles.chipOn]}>
            <Text style={[TypeScale.label, { color: on ? Maple.white : Maple.navy }]}>{on ? `Question ${a.n}` : String(a.n)}</Text>
            {isMarked(a) ? <Icon name="tick" size={13} color={on ? Maple.white : Maple.successText} strokeWidth={3} /> : null}
          </Tap>
        );
      })}
    </View>
  );
}

function Guide({ answer, awards, onChange }: { answer: PaperAnswer; awards: Awards; onChange: (next: Awards) => void }) {
  const step = (line: number, by: 1 | -1) => onChange(moved(awards, answer, line, by));
  return (
    <View>
      <View style={[styles.line, styles.head]}>
        <Type role="label">Marking guide</Type>
        <Type role="label">Marks</Type>
      </View>
      {answer.guide.map((g, i) => (
        <View key={i} style={styles.line}>
          <Type role="bodySecondary" style={styles.grow}>
            {g.says}
          </Type>
          {isBlank(answer) ? null : (
            <Tap label={`Fewer marks: ${g.says}`} disabled={awards[i] === 0} onPress={() => step(i, -1)} style={styles.step}>
              <Text style={[TypeScale.label, styles.navy]}>−</Text>
            </Tap>
          )}
          <Text style={[TypeScale.label, styles.navy, styles.award]}>{awardSays(isBlank(answer) ? 0 : awards[i], g.marks)}</Text>
          {isBlank(answer) ? null : (
            <Tap label={`More marks: ${g.says}`} disabled={awards[i] === g.marks} onPress={() => step(i, 1)} style={styles.step}>
              <Text style={[TypeScale.label, styles.navy]}>+</Text>
            </Tap>
          )}
        </View>
      ))}
    </View>
  );
}

function Total({ sheet, work, onSending }: { sheet: PaperSheet; work: Work; onSending: () => void }) {
  const { wide } = useShell();
  const { submit, busy, error } = useSendPaper(work.id);
  const [reason, setReason] = useState('');
  const name = firstName(work.studentName);
  const state = sendState(sheet);
  const send = async () => {
    onSending();
    const done = await submit({ feedback: sheet.feedback, version: sheet.version, reason: reason.trim() });
    if (done.status !== 'done') return;
    setReason('');
    toast(`Result sent to ${work.studentName} (${scoreOf(sheet)}/${sheet.total_marks}).`);
  };
  return (
    <Panel style={[styles.total, wide && styles.totalWide]}>
      <Type role="label">Paper total</Type>
      <View style={styles.score}>
        <Type role="pageTitle" heading={false}>
          {String(scoreOf(sheet))}
        </Type>
        <Type role="meta">/ {sheet.total_marks}</Type>
      </View>
      <Type role="meta">{sharesSay(sheet)}</Type>
      {state === 'correct' ? <Field label={`Why the mark changed (${name} reads this)`} value={reason} onChangeText={setReason} maxLength={500} multiline /> : null}
      <Button label={state === 'sent' ? 'Result sent' : state === 'correct' ? 'Send the corrected result' : `Send result to ${name}`} busy={busy} disabled={state === 'wait' || state === 'sent' || (state === 'correct' && !reason.trim())} onPress={() => void send()} />
      {state === 'wait' ? <Type role="meta">Opens when every answer is marked.</Type> : null}
      {state === 'sent' ? <Type role="meta">{`${name} has this result. Changing a mark lets you send a corrected one.`}</Type> : null}
      {state === 'correct' ? <Type role="meta">{`${name} still has ${sheet.sent_score} / ${sheet.total_marks}.`}</Type> : null}
      <ErrorText message={error?.message ?? null} />
    </Panel>
  );
}

/** One learner's paper. It is drawn afresh for each of them, so marks not yet saved never pass to another. */
function Paper({ sheet, work, onSending }: { sheet: PaperSheet; work: Work; onSending: () => void }) {
  const [picked, setPicked] = useState<number | null>(() => firstAnswer(sheet));
  /** Marks given on the page and not saved yet, by question. */
  const [given, setGiven] = useState<Readonly<Record<number, Awards>>>({});
  const { mutateAsync, isPending, error } = useMarkAnswer(work.id);
  const answer = sheet.answers.find((a) => a.n === picked);
  const awards = answer ? (given[answer.n] ?? openingAwards(answer)) : [];
  const next = answer ? nextAnswer(sheet, answer.n) : null;

  const save = async () => {
    if (!answer || !isWhole(awards)) return;
    try {
      const saved = await mutateAsync({ n: answer.n, awards });
      setGiven((g) => Object.fromEntries(Object.entries(g).filter(([n]) => Number(n) !== answer.n)));
      const on = nextAnswer(saved, answer.n);
      if (on !== null) setPicked(on);
      else toast('Marks saved.');
    } catch {
      // The reason is shown under the guide, and the marks stay where they are.
    }
  };

  return (
    <>
      <Panel style={styles.paper}>
        <View style={styles.top}>
          <View style={styles.grow}>
            <Type role="cardTitle">{work.studentName}</Type>
            <Type role="meta">{`${sheet.name}${handedIn(work.submittedAt)}`}</Type>
          </View>
          <Badge label={toMarkSays(sheet)} tone={sheet.to_mark > 0 ? 'warning' : 'good'} />
        </View>
        {answer ? (
          <>
            <Chips sheet={sheet} open={answer.n} onOpen={setPicked} />
            <Text style={[TypeScale.body, styles.question]}>{answer.question}</Text>
            {answer.figure_url ? <Image source={{ uri: `${API_URL}${answer.figure_url}` }} style={styles.figure} contentFit="contain" accessibilityLabel={answer.figure_label || `Figure for question ${answer.n}`} /> : null}
            <View style={styles.answer}>
              <Type role="body">{isBlank(answer) ? 'Nothing was written for this question.' : answer.answer}</Type>
            </View>
            <Guide answer={answer} awards={awards} onChange={(to) => setGiven((g) => ({ ...g, [answer.n]: to }))} />
            <ErrorText message={error?.message ?? null} />
            {isBlank(answer) ? null : (
              <View style={styles.save}>
                <Button label={next === null ? 'Save marks' : 'Save and next answer'} busy={isPending} disabled={!isWhole(awards)} onPress={() => void save()} />
              </View>
            )}
          </>
        ) : (
          <Type role="body">This paper has no written answers. Maple has marked all of it.</Type>
        )}
      </Panel>
      <Total sheet={sheet} work={work} onSending={onSending} />
    </>
  );
}

/** onSending is called as a result goes, so the page stays on this learner once they no longer wait to be marked. */
export function PaperMarking({ work, onSending }: { work: Work; onSending: () => void }) {
  const { data, error, refetch } = usePaperSheet(work.id);
  if (data) return <Paper key={work.id} sheet={data} work={work} onSending={onSending} />;
  return (
    <Panel style={styles.paper}>
      {error ? (
        <>
          <ErrorText message={error.message} />
          <Button label="Try again" onPress={() => void refetch()} />
        </>
      ) : (
        <Loading label="Opening the paper" />
      )}
    </Panel>
  );
}

/** What the learner is shown of the paper: its total, and each written answer's marks. */
export function PaperStudentView({ work }: { work: Work }) {
  const { data } = usePaperSheet(work.id);
  if (!data) return <Loading label="Opening the paper" />;
  const rows = [
    { says: 'Multiple choice', marks: `${data.maple_marks}` },
    ...data.answers.map((a) => ({ says: `Question ${a.n}`, marks: isBlank(a) ? `0 / ${a.out_of}` : awardSays(a.awards?.reduce((sum, m) => sum + m, 0) ?? null, a.out_of) })),
  ];
  return (
    <View style={styles.view}>
      <Type role="sectionTitle">{data.sent_score === null ? 'No result sent yet' : `${data.sent_score} / ${data.total_marks}`}</Type>
      {rows.map((r) => (
        <View key={r.says} style={styles.line}>
          <Type role="meta" style={styles.grow}>
            {r.says}
          </Type>
          <Text style={[TypeScale.label, styles.navy]}>{r.marks}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  navy: { color: Maple.navy },
  paper: { flex: 1, minWidth: 0, padding: Space.lg, gap: Space.md },
  top: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  chip: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs, minHeight: 36, minWidth: 44, justifyContent: 'center', paddingHorizontal: Space.sm, borderRadius: Radii.pill, borderWidth: 1, borderColor: Maple.borderStrong, backgroundColor: Maple.surface },
  chipOn: { borderColor: Maple.blue, backgroundColor: Maple.blue },
  question: { fontWeight: '700', color: Maple.navy },
  figure: { width: '100%', height: FIGURE_HEIGHT },
  answer: { padding: Space.sm, borderRadius: Radii.control, backgroundColor: Maple.blueSoft },
  line: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, minHeight: 44, paddingVertical: Space.xs, borderBottomWidth: 1, borderBottomColor: Maple.border },
  head: { justifyContent: 'space-between', paddingHorizontal: Space.sm, borderBottomWidth: 0, backgroundColor: Maple.blueSoft },
  step: { width: 32, height: 32, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface, alignItems: 'center', justifyContent: 'center' },
  award: { minWidth: 44, textAlign: 'center', fontWeight: '700' },
  save: { alignSelf: 'flex-start' },
  total: { gap: Space.xs, padding: Space.lg, alignSelf: 'stretch' },
  totalWide: { width: TOTAL_WIDTH, alignSelf: 'flex-start' },
  score: { flexDirection: 'row', alignItems: 'baseline', gap: Space.xxs },
  view: { gap: Space.xs },
});
