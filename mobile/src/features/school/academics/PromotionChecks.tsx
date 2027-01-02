/**
 * What a Director of Studies and a Headteacher do about promotion besides the final decision: agree a class teacher's
 * recommendations or send them back, and answer parents who asked for a review.
 */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ErrorText, Loading, Tap } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { ui } from '@/features/learner/activity/page-style';
import { PageButton, TextBox } from '@/features/learner/activity/parts';
import { averageWords, className, type ClassReview, decidedWords, type Kind, type ParentRequest, recommendWords, type ReviewLearner, whyWords } from '@/features/promotion/promotion';
import { useAnswerRequest, usePromotionReview, useReviewActions, useReviewRequests } from '@/features/promotion/promotion-api';
import { Drawer, Problem } from '@/features/teacher/marking/marking-parts';
import { dayMonthYear } from '@/lib/format/dates';
import { toast } from '@/lib/toast';

const WORDS_MAX = 1000;
const messageOf = (e: unknown) => (e instanceof Error ? e.message : 'Not saved. Try again.');

interface AgreeProps {
  readonly school: number;
  /** The classes whose recommendations wait for the Director of Studies. */
  readonly reviews: readonly ClassReview[];
  readonly onClose: () => void;
}

export function AgreeBox({ school, reviews, onClose }: AgreeProps) {
  const [picked, setPicked] = useState(0);
  const open = reviews.find((r) => r.class_id === picked) ?? reviews[0];
  return open ? <ClassToAgree key={open.class_id} school={school} open={open} reviews={reviews} onPick={setPicked} onClose={onClose} /> : null;
}

function ClassToAgree({ school, open, reviews, onPick, onClose }: AgreeProps & { readonly open: ClassReview; readonly onPick: (id: number) => void }) {
  const review = usePromotionReview(school, open.class_id);
  const actions = useReviewActions(school, open.class_id);
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const step = async (agree: boolean) => {
    if (!agree && !note.trim()) {
      setProblem('Say what the class teacher should look at again.');
      return;
    }
    try {
      await actions.step(agree ? 'agree' : 'return', agree ? '' : note.trim());
      toast(agree ? 'Agreed. The Headteacher decides next.' : 'Sent back to the class teacher.');
      if (reviews.length === 1) onClose();
    } catch (e) {
      setProblem(messageOf(e));
    }
  };
  const footer = review.data ? (
    <View style={st.foot}>
      <Problem says={problem} />
      <View style={st.buttons}>
        <PageButton label="Send back" look="quiet" onPress={() => step(false)} />
        <PageButton label="Agree, send to Headteacher" onPress={() => step(true)} />
      </View>
    </View>
  ) : undefined;
  return (
    <Drawer visible wide title="Check class recommendations" subtitle={`${className(open.class)} · ${open.sent_by}${open.sent_at ? ` sent these on ${dayMonthYear(open.sent_at)}` : ''}`} onClose={onClose} footer={footer}>
      {reviews.length > 1 ? (
        <View style={st.chips} accessibilityRole="radiogroup" accessibilityLabel="Class">
          {reviews.map((r) => (
            <Tap key={r.class_id} role="radio" checked={r.class_id === open.class_id} label={className(r.class)} onPress={() => onPick(r.class_id)} style={[st.chip, r.class_id === open.class_id && st.chipOn]}>
              <Text style={[st.chipText, r.class_id === open.class_id && st.chipTextOn]}>{className(r.class)}</Text>
            </Tap>
          ))}
        </View>
      ) : null}
      {review.isError ? <ErrorText message={review.error.message} /> : null}
      {review.isPending ? <Loading label="Loading the recommendations" /> : null}
      {review.data ? (
        <>
          <View>
            {review.data.learners.map((x) => (
              <Recommended key={x.id} x={x} why={whyWords(x, review.data.targets)} />
            ))}
          </View>
          <TextBox label="What the class teacher should look at again, if you send it back" tall maxLength={WORDS_MAX} value={note} onChangeText={setNote} />
        </>
      ) : null}
    </Drawer>
  );
}

/** A learner with what is recommended, and why: where it is not what Maple suggests, that is said too. */
function Recommended({ x, why }: { x: ReviewLearner; why: string }) {
  const differs = x.recommended !== '' && x.recommended !== x.suggested;
  return (
    <View style={st.learner}>
      <View style={st.line}>
        <Text style={[ui.strong, ui.grow]}>{x.name}</Text>
        <Text style={st.value}>{averageWords(x.average)}</Text>
      </View>
      <Text style={ui.strong}>{recommendWords(x.recommended) || 'Nothing recommended yet'}</Text>
      <Text style={ui.text}>{why}</Text>
      {differs ? <Text style={ui.text}>{`Maple suggests: ${recommendWords(x.suggested)}.`}</Text> : null}
      {x.reason ? <Text style={ui.text}>{`Class teacher’s reason: ${x.reason}`}</Text> : null}
    </View>
  );
}

export function RequestsBox({ school, onClose }: { school: number; onClose: () => void }) {
  const requests = useReviewRequests(school);
  const answer = useAnswerRequest(school);
  const waiting = (requests.data ?? []).filter((r) => !r.answered_at);
  const answered = (requests.data ?? []).filter((r) => r.answered_at);
  return (
    <Drawer visible wide title="Parents asking for a review" onClose={onClose}>
      {requests.isError ? <ErrorText message={requests.error.message} /> : null}
      {requests.isPending ? <Loading label="Loading parents’ requests" /> : null}
      {requests.data && waiting.length === 0 ? <Text style={ui.text}>No parent is waiting for an answer.</Text> : null}
      {waiting.map((r) => (
        <Request key={r.id} r={r} answer={(words) => answer(r.id, words)} />
      ))}
      {answered.map((r) => (
        <Request key={r.id} r={r} />
      ))}
    </Drawer>
  );
}

function Request({ r, answer }: { r: ParentRequest; answer?: (words: string) => Promise<void> }) {
  const [words, setWords] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const send = async () => {
    if (!answer) return;
    try {
      await answer(words.trim());
      toast('Answered. The parent is told.');
    } catch (e) {
      setProblem(messageOf(e));
    }
  };
  return (
    <View style={st.request}>
      <Text style={ui.strong}>{`${r.learner}, ${className(r.class)}`}</Text>
      <Text style={ui.quiet}>{`${decidedWords(r.decided as Kind, r.class)} · ${r.asked_by} asked on ${dayMonthYear(r.asked_at)}`}</Text>
      <Text style={ui.text}>{r.reason}</Text>
      {answer ? (
        <>
          <TextBox label={`Your answer to ${r.asked_by}`} tall maxLength={WORDS_MAX} value={words} onChangeText={setWords} />
          <Problem says={problem} />
          <View style={st.buttons}>
            <PageButton label="Send answer" disabled={!words.trim()} onPress={send} />
          </View>
        </>
      ) : (
        <Text style={ui.text}>{`The school’s answer${r.answered_at ? `, ${dayMonthYear(r.answered_at)}` : ''}: ${r.answer}`}</Text>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  foot: { flex: 1, gap: Space.sm },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: Space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  chip: { minHeight: 44, justifyContent: 'center', paddingHorizontal: Space.md, borderRadius: Radii.pill, borderWidth: 1, borderColor: Maple.borderStrong, backgroundColor: Maple.surface },
  chipOn: { backgroundColor: Maple.blue, borderColor: Maple.blue },
  chipText: { ...TypeScale.label, color: Maple.navy },
  chipTextOn: { color: Maple.white },
  learner: { gap: Space.xxs, paddingVertical: Space.sm, borderBottomWidth: 1, borderBottomColor: Maple.border },
  line: { flexDirection: 'row', gap: Space.sm },
  value: { ...TypeScale.bodySecondary, color: Maple.navy },
  request: { gap: Space.xs, padding: Space.sm, borderRadius: Radii.controlLarge, borderWidth: 1, borderColor: Maple.border },
});
