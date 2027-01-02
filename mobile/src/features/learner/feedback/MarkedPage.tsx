/** A marked assignment, from Edwin's reference: the mark and why, the marked pages, the teacher's words, and what next. */
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useWindowDimensions } from '@/lib/window-size';

import { PageScroll } from '@/components/shell/PageScroll';
import { Maple, Space } from '@/constants/maple';
import { ReviewCard } from '@/features/learner/review/ReviewCard';
import { WorkButton } from '@/features/learner/work/WorkButton';
import { card } from '@/features/learner/work/work-style';

import { AttemptsCard } from './AttemptsCard';
import { AnnotatedWork } from './AnnotatedWork';
import { BreakdownCard, Points } from './Breakdown';
import { LookBack } from './LookBack';
import { lostMarks, type MarkedActions, type MarkedPageData, type MarkedTab } from './marked';
import { MarkedHead } from './MarkedHead';
import { NextSteps } from './NextSteps';
import { PeerReviews } from './PeerReviews';
import { PracticeCard } from './PracticeCard';
import { TeacherCard } from './TeacherCard';
import { VideoCard, VideoPlayer } from './VideoCard';
import { Words } from './Words';

/** Two columns from this width; one under it. */
const DESKTOP = 1180;
const PHONE = 640;

/** Each criterion that lost marks, with why. */
function LostMarks({ work, onHandIn }: { work: MarkedPageData; onHandIn: () => void }) {
  const lost = lostMarks(work.criteria);
  if (work.criteria.length === 0) return null;
  return (
    <View style={card.card}>
      <Text style={card.title} accessibilityRole="header">
        Where you lost marks
      </Text>
      {lost.length === 0 ? <Text style={card.text}>Nowhere. You got every mark.</Text> : null}
      {lost.map((c) => (
        <View key={c.key} style={[card.line, styles.lost]}>
          <View style={card.row}>
            <Text style={[card.name, card.grow]}>{`${c.label}: ${c.lost} ${c.lost === 1 ? 'mark' : 'marks'}`}</Text>
            <Points score={c.score} max={c.max} />
          </View>
          {c.note ? <Words text={c.note} style={card.text} /> : null}
        </View>
      ))}
      <WorkButton label="See what you handed in" icon="doc" look="small" onPress={onHandIn} />
    </View>
  );
}

/** The answer the teacher would give, for the learner to set beside their own. */
function ModelAnswer({ text }: { text: string }) {
  return (
    <View style={card.card}>
      <Text style={card.title} accessibilityRole="header">
        Model answer
      </Text>
      <Text style={card.text}>One way to get every mark. Compare it with what you handed in.</Text>
      <Words text={text} style={card.text} />
    </View>
  );
}

export function MarkedPage({ work, actions }: { work: MarkedPageData; actions: MarkedActions }) {
  const { width } = useWindowDimensions();
  const [tab, setTab] = useState<MarkedTab>('overview');
  /** The learner pressed the video's picture, so its player starts at once. */
  const [playNow, setPlayNow] = useState(false);
  const wide = width >= DESKTOP;
  const phone = width < PHONE;

  const onTab = (next: MarkedTab) => {
    setPlayNow(false);
    setTab(next);
  };
  const play = () => {
    setPlayNow(true);
    setTab('media');
  };
  const onHandIn = () => router.push({ pathname: '/learn/assignments/[id]', params: { id: work.ref } });

  const breakdown = <BreakdownCard work={work} phone={phone} />;
  const teacher = <TeacherCard work={work} phone={phone} />;
  const pages = <AnnotatedWork pages={work.pages} title={work.title} phone={phone} download={actions.download} onHandIn={onHandIn} />;
  const body: Record<MarkedTab, () => React.JSX.Element> = {
    overview: () => (
      <View style={wide ? styles.columns : styles.stack}>
        <View style={wide ? styles.left : styles.stack}>
          {breakdown}
          {teacher}
        </View>
        <View style={wide ? styles.right : styles.stack}>
          {pages}
          {work.video ? <VideoCard video={work.video} onPlay={play} phone={phone} /> : null}
        </View>
      </View>
    ),
    detail: () => (
      <View style={wide ? styles.columns : styles.stack}>
        <View style={wide ? styles.left : styles.stack}>{breakdown}</View>
        <View style={wide ? styles.right : styles.stack}>
          <LostMarks work={work} onHandIn={onHandIn} />
          <View style={card.card}>
            <Text style={card.title} accessibilityRole="header">
              Teacher’s comment
            </Text>
            <Words text={work.comment || 'Your teacher marked this without a written comment.'} style={card.text} />
          </View>
        </View>
      </View>
    ),
    pages: () => <View style={styles.reading}>{pages}</View>,
    media: () => (
      <View style={styles.stack}>
        {work.video ? <VideoPlayer video={work.video} playNow={playNow} wide={wide} /> : null}
        {teacher}
        {work.video || work.voice ? null : <Text style={card.text}>Your teacher sent no voice note or video with this assignment.</Text>}
      </View>
    ),
    practice: () => <PracticeCard practice={work.practice} practise={actions.practise} />,
  };

  return (
    <PageScroll style={styles.page} contentContainerStyle={[styles.content, phone && styles.contentPhone]} keyboardShouldPersistTaps="handled">
      <MarkedHead work={work} tab={tab} onTab={onTab} wide={wide} phone={phone} />
      {body[tab]()}
      {work.model_answer && (tab === 'overview' || tab === 'detail') ? <ModelAnswer text={work.model_answer} /> : null}
      {tab === 'overview' || tab === 'detail' ? <PeerReviews reviews={work.peer_reviews} /> : null}
      {work.peer_review && tab === 'overview' ? <ReviewCard id={work.ref} /> : null}
      {tab === 'overview' ? <AttemptsCard work={work} onHandIn={onHandIn} /> : null}
      {work.thinking && tab === 'overview' ? <LookBack thinking={work.thinking} onKeep={actions.reflect} phone={phone} /> : null}
      <NextSteps work={work} actions={actions} onPractice={() => onTab('practice')} wide={wide} phone={phone} />
    </PageScroll>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: Maple.canvas },
  content: { paddingHorizontal: Space.lg, paddingTop: Space.xs, paddingBottom: Space.xl, gap: Space.sm },
  contentPhone: { paddingHorizontal: Space.md },
  columns: { flexDirection: 'row', alignItems: 'stretch', gap: Space.md },
  left: { flex: 126, minWidth: 0, gap: Space.md },
  right: { flex: 100, minWidth: 0, gap: Space.md },
  stack: { gap: Space.sm },
  reading: { width: '100%', maxWidth: 1100, alignSelf: 'center' },
  lost: { gap: Space.xxs, paddingVertical: Space.sm },
});
