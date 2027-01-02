/** A classmate's work, without their name, and what the learner says about it. It gives no mark. */
import Head from 'expo-router/head';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { PageScroll } from '@/components/shell/PageScroll';
import { ErrorText, Tap, usePageTitle } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { TextBox } from '@/features/learner/activity/parts';
import { SolutionEditor } from '@/features/learner/work/editor/SolutionEditor';
import { MathText } from '@/features/learner/work/MathText';
import { CodeText } from '@/features/learner/work/panes/CodePane';
import { card } from '@/features/learner/work/work-style';
import { WorkButton } from '@/features/learner/work/WorkButton';
import { PAGE_GUTTER_PHONE } from '@/lib/layout';
import { useWindowDimensions } from '@/lib/window-size';

import { PEER_ANSWERS, type PeerAnswer, type ReviewGiven, type ReviewPageData } from './review-live';
import { reviewWords } from './ReviewCard';

const WIDE = 960;
const PHONE = 640;
const MAX_WORDS = 1000;
const nothing = () => undefined;

export interface ReviewActions {
  readonly open: () => void;
  readonly give: (id: number, review: ReviewGiven) => void;
  readonly busy: boolean;
  readonly error: string | null;
}

type Work = NonNullable<ReviewPageData['work']>;

function ClassmatesWork({ work }: { work: Work }) {
  return (
    <View style={card.card}>
      <Text style={card.title} accessibilityRole="header">
        A classmate’s work
      </Text>
      {work.solution || work.final_answer ? (
        <View style={styles.paper}>
          <SolutionEditor solution={work.solution} finalAnswer={work.final_answer} picture="" pictureName="" editable={false} full={false} onChange={nothing} onFull={nothing} />
        </View>
      ) : null}
      {work.code ? (
        <>
          <Text style={card.name}>{`Code (${work.code_language})`}</Text>
          <CodeText code={work.code} />
        </>
      ) : null}
      <Text style={card.quiet}>Only typed work is shown. Photos and files stay with your teacher.</Text>
    </View>
  );
}

function ReviewForm({ id, criteria, actions }: { id: number; criteria: ReviewPageData['criteria']; actions: ReviewActions }) {
  const [said, setSaid] = useState<Readonly<Record<string, PeerAnswer>>>({});
  const [strengths, setStrengths] = useState('');
  const [improve, setImprove] = useState('');
  // What was wrong with the last try goes once they write again.
  const [changed, setChanged] = useState(false);
  const write = (set: (words: string) => void) => (words: string) => {
    set(words);
    setChanged(true);
  };
  const send = () => {
    setChanged(false);
    actions.give(id, { strengths, improve, criteria: said });
  };
  return (
    <View style={card.card}>
      <Text style={card.title} accessibilityRole="header">
        Your review
      </Text>
      <Text style={card.text}>Be kind and be exact. Talk about the work, not the person.</Text>
      {criteria.map((c) => (
        <View key={c.key} style={styles.criterion}>
          <Text style={card.name}>{c.name}</Text>
          {c.description ? <Text style={card.text}>{c.description}</Text> : null}
          <View style={styles.answers} accessibilityRole="radiogroup" accessibilityLabel={c.name}>
            {PEER_ANSWERS.map(({ answer, label }) => {
              const on = said[c.key] === answer;
              return (
                <Tap key={answer} role="radio" checked={on} label={`${c.name}: ${label}`} onPress={() => setSaid((was) => ({ ...was, [c.key]: answer }))} style={[styles.answer, on && styles.answerOn]}>
                  <Text style={[styles.answerText, on && styles.answerTextOn]}>{label}</Text>
                </Tap>
              );
            })}
          </View>
        </View>
      ))}
      <TextBox label="What works well" tall maxLength={MAX_WORDS} value={strengths} onChangeText={write(setStrengths)} placeholder="Name one thing they did well and where you saw it" />
      <TextBox label="What to improve" tall maxLength={MAX_WORDS} value={improve} onChangeText={write(setImprove)} placeholder="Name one thing that would make it better" />
      <ErrorText message={changed ? null : actions.error} />
      <WorkButton label="Send review" busy={actions.busy} onPress={send} />
      <Text style={card.quiet}>Your classmate doesn’t see your name. Your teacher does, and reads every review. You can’t change it once it is sent.</Text>
    </View>
  );
}

export function ReviewPage({ page, assignment, actions }: { page: ReviewPageData; assignment: string; actions: ReviewActions }) {
  const { width } = useWindowDimensions();
  const titleType = usePageTitle();
  const phone = width < PHONE;
  const wide = width >= WIDE;
  const { text, open } = reviewWords(page);
  const { work } = page;
  return (
    <PageScroll style={styles.page} contentContainerStyle={[styles.content, phone && styles.contentPhone]} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      <Head>
        <title>{`Peer review: ${page.title}`}</title>
      </Head>
      <View style={styles.head}>
        <Text style={[titleType, styles.title]} accessibilityRole="header" aria-level={1}>
          Peer review
        </Text>
        <Text style={styles.sub}>{work ? `${page.title} · ${page.given + 1} of ${page.wanted}` : page.title}</Text>
      </View>
      {work ? (
        <View style={wide ? styles.columns : styles.stack}>
          <View style={[styles.part, wide && styles.half]}>
            {page.instructions ? (
              <View style={card.card}>
                <Text style={card.title} accessibilityRole="header">
                  The task
                </Text>
                <MathText text={page.instructions} style={card.text} />
              </View>
            ) : null}
            <ClassmatesWork work={work} />
          </View>
          <View style={[styles.part, wide && styles.half]}>
            <ReviewForm key={work.review_id} id={work.review_id} criteria={page.criteria} actions={actions} />
          </View>
        </View>
      ) : (
        <View style={[card.card, styles.wait]} accessibilityLiveRegion="polite">
          <Text style={styles.sub}>{text}</Text>
          {open && page.given === 0 ? <Text style={card.text}>Once you open it, you can’t hand your own work in again unless your teacher returns it.</Text> : null}
          <ErrorText message={actions.error} />
          {open ? (
            <WorkButton label={page.given > 0 ? 'Open the next one' : 'Open a classmate’s work'} busy={actions.busy} onPress={actions.open} />
          ) : (
            <WorkButton label="Back to my work" look="quiet" onPress={() => router.dismissTo({ pathname: '/learn/assignments/[id]', params: { id: assignment } })} />
          )}
        </View>
      )}
    </PageScroll>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: Maple.canvas },
  content: { paddingHorizontal: Space.lg, paddingTop: Space.md, paddingBottom: Space.xl, gap: Space.md },
  contentPhone: { paddingHorizontal: PAGE_GUTTER_PHONE },
  head: { gap: Space.xxs },
  title: { color: Maple.navy },
  sub: { ...TypeScale.body, color: Maple.body },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.md },
  stack: { gap: Space.md },
  part: { gap: Space.md },
  half: { flex: 1, minWidth: 0 },
  paper: { borderWidth: 1, borderColor: Maple.border, borderRadius: Radii.card, overflow: 'hidden' },
  criterion: { gap: Space.xs, paddingVertical: Space.xs },
  answers: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  answer: { minHeight: 40, justifyContent: 'center', paddingHorizontal: Space.md, borderRadius: Radii.pill, borderWidth: 1, borderColor: Maple.borderStrong, backgroundColor: Maple.surface },
  answerOn: { borderColor: Maple.blue, backgroundColor: Maple.blue },
  answerText: { ...TypeScale.label, color: Maple.navy },
  answerTextOn: { color: Maple.white },
  wait: { width: '100%', maxWidth: 560, alignSelf: 'center', gap: Space.sm, padding: Space.lg },
});
