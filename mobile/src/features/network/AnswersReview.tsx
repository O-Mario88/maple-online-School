/**
 * A teacher's review of the answers to their School Network question: the question as learners saw
 * it, then each learner's answer with a Helpful mark and written feedback, which the learner sees.
 * Desktop draws inside the teacher's network frame; phones get one column.
 */
import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { PageScroll } from '@/components/shell/PageScroll';
import { Button, Tap } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { LearnerPhoneTop } from '@/features/learner/dashboard/DashPhone';
import { PAGE_TITLE } from '@/lib/fonts/type';
import type { FeedHome } from '@/lib/network/feed';
import { answeredLine, dueLine } from '@/lib/network/learner-home';
import type { AnswerReview, QuestionReview } from '@/lib/network/review';

import { NetworkFrame } from './NetworkFrame';

/** Real builds: saving feedback (resolves false when it couldn't; the page keeps the draft). */
export interface ReviewOps {
  feedback: (answerId: string, text: string, helpful: boolean) => Promise<boolean>;
}

interface Saved {
  helpful: boolean;
  feedback: string;
}

function useReview(review: QuestionReview, ops?: ReviewOps) {
  const [saved, setSaved] = useState<Readonly<Record<string, Saved>>>(() => Object.fromEntries(review.answers.map((a) => [a.id, { helpful: a.helpful, feedback: a.feedback }])));
  const [drafts, setDrafts] = useState<Readonly<Record<string, Saved>>>({});
  const [sending, setSending] = useState<string | null>(null);
  const current = (id: string): Saved => drafts[id] ?? saved[id] ?? { helpful: false, feedback: '' };
  return {
    current,
    editing: (id: string) => drafts[id] != null,
    edit: (id: string, change: Partial<Saved>) => setDrafts((d) => ({ ...d, [id]: { ...current(id), ...change } })),
    sending,
    /** Sends the answer's feedback; the sample build only keeps it on the page. */
    send: async (id: string) => {
      const next = drafts[id];
      if (!next) return;
      setSending(id);
      try {
        const ok = ops ? await ops.feedback(id, next.feedback.trim(), next.helpful) : true;
        if (!ok) return;
        setSaved((x) => ({ ...x, [id]: { ...next, feedback: next.feedback.trim() } }));
        setDrafts(({ [id]: _sent, ...rest }) => rest);
      } finally {
        setSending(null);
      }
    },
  };
}

type Review = ReturnType<typeof useReview>;

function Question({ q }: { q: QuestionReview }) {
  const due = dueLine(q.due);
  return (
    <View style={s.card}>
      <View style={s.tag}>
        <Icon name="help" size={14} color={Maple.blueText} />
        <Text style={s.tagText}>{q.tag}</Text>
      </View>
      <Text style={s.title} {...PAGE_TITLE}>
        {q.title}
      </Text>
      {q.prompt ? <Text style={s.body}>{q.prompt}</Text> : null}
      <Text style={s.meta}>{[answeredLine(q.answered), due].filter(Boolean).join(' · ')}</Text>
      <Text style={s.meta}>Only you see every answer. Each learner sees your feedback on their own answer.</Text>
    </View>
  );
}

function Answer({ a, r }: { a: AnswerReview; r: Review }) {
  const now = r.current(a.id);
  const editing = r.editing(a.id);
  return (
    <View style={s.card}>
      <View style={s.head}>
        <View style={s.avatar}>
          <Icon name="person" size={16} color={Maple.secondary} />
        </View>
        <View style={s.flex}>
          <Text style={s.name}>{a.name}</Text>
          <Text style={s.meta}>{a.ago}</Text>
        </View>
        <Tap onPress={() => r.edit(a.id, { helpful: !now.helpful })} selected={now.helpful} label={now.helpful ? 'Marked helpful' : 'Mark as helpful'} style={s.helpful} hoverStyle={s.hover}>
          <Icon name="star" size={16} color={now.helpful ? Maple.warning : Maple.secondary} />
          <Text style={[s.meta, now.helpful && s.on]}>Helpful</Text>
        </Tap>
      </View>
      <Text style={s.body}>{a.body}</Text>
      {!editing && now.feedback ? (
        <View style={s.feedback}>
          <Text style={s.feedbackLabel}>Your feedback</Text>
          <Text style={s.body}>{now.feedback}</Text>
          <View style={s.end}>
            <Button label="Edit Feedback" icon="edit" variant="tertiary" compact onPress={() => r.edit(a.id, {})} />
          </View>
        </View>
      ) : (
        <>
          <TextInput
            value={now.feedback}
            onChangeText={(feedback) => r.edit(a.id, { feedback })}
            multiline
            placeholder="Write feedback for this learner…"
            placeholderTextColor={Maple.muted}
            accessibilityLabel={`Feedback for ${a.name}`}
            style={s.input}
            textAlignVertical="top"
          />
          <View style={s.end}>
            <Button label={r.sending === a.id ? 'Sending…' : 'Send Feedback'} icon="arrowRight" compact disabled={!editing || r.sending === a.id} onPress={() => void r.send(a.id)} />
          </View>
        </>
      )}
    </View>
  );
}

function Body({ review, r }: { review: QuestionReview; r: Review }) {
  return (
    <>
      <Question q={review} />
      <Text style={s.section} accessibilityRole="header">
        {review.answers.length ? 'Learners’ Answers' : 'No answers yet'}
      </Text>
      {review.answers.map((a) => (
        <Answer key={a.id} a={a} r={r} />
      ))}
    </>
  );
}

interface Props {
  review: QuestionReview;
  ops?: ReviewOps;
}

export function AnswersReviewDesk({ review, viewer, ops }: Props & { viewer: FeedHome }) {
  const r = useReview(review, ops);
  return (
    <NetworkFrame person={viewer.person} account={viewer.account} sections={viewer.nav} active="qa" search={viewer.search} roles={viewer.roles}>
      <View style={s.column}>
        <Body review={review} r={r} />
      </View>
    </NetworkFrame>
  );
}

export function AnswersReviewPhone({ review, ops }: Props) {
  const r = useReview(review, ops);
  return (
    <View style={s.phone}>
      <LearnerPhoneTop />
      <PageScroll contentContainerStyle={s.phonePage}>
        <Body review={review} r={r} />
      </PageScroll>
    </View>
  );
}

const COLUMN = 760;
const AVATAR = 36;

const s = StyleSheet.create({
  column: { maxWidth: COLUMN, width: '100%', gap: Space.md },
  card: { backgroundColor: Maple.surface, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.border, padding: Space.md, gap: Space.sm },
  tag: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs, alignSelf: 'flex-start', backgroundColor: Maple.blueSoft, borderRadius: Radii.pill, paddingHorizontal: Space.sm, paddingVertical: Space.xxs },
  tagText: { ...TypeScale.meta, color: Maple.blueText, fontWeight: '600' },
  title: { ...TypeScale.displayCard, color: Maple.navy },
  body: { ...TypeScale.body, color: Maple.body },
  meta: { ...TypeScale.meta, color: Maple.secondary },
  section: { ...TypeScale.cardTitle, color: Maple.navy, fontWeight: '700' },
  head: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  avatar: { width: AVATAR, height: AVATAR, borderRadius: Radii.pill, backgroundColor: Maple.subtle, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1 },
  name: { ...TypeScale.label, color: Maple.navy, fontWeight: '700' },
  helpful: { flexDirection: 'row', alignItems: 'center', gap: Space.xxs, minHeight: 32, paddingHorizontal: Space.sm, borderRadius: Radii.pill, borderWidth: 1, borderColor: Maple.border },
  hover: { backgroundColor: Maple.subtle },
  on: { color: Maple.warningText, fontWeight: '600' },
  feedback: { backgroundColor: Maple.successSoft, borderRadius: Radii.control, padding: Space.sm, gap: Space.xxs },
  feedbackLabel: { ...TypeScale.meta, color: Maple.successText, fontWeight: '700' },
  input: { ...TypeScale.body, color: Maple.navy, minHeight: 88, borderWidth: 1, borderColor: Maple.borderStrong, borderRadius: Radii.control, padding: Space.sm },
  end: { flexDirection: 'row', justifyContent: 'flex-end' },
  phone: { flex: 1, backgroundColor: Maple.canvas },
  phonePage: { padding: Space.md, gap: Space.md },
});
