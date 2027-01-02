/** What classmates said about the learner's work. It doesn't say who wrote it, and it is no part of the mark. */
import { StyleSheet, Text, View } from 'react-native';

import { Maple, Space } from '@/constants/maple';
import { peerAnswerLabel } from '@/features/learner/review/review-live';
import { card } from '@/features/learner/work/work-style';

import type { MarkedPageData } from './marked';

export function PeerReviews({ reviews }: { reviews: MarkedPageData['peer_reviews'] }) {
  if (reviews.length === 0) return null;
  return (
    <View style={card.card}>
      <Text style={card.title} accessibilityRole="header">
        What your classmates said
      </Text>
      <Text style={card.quiet}>These are not part of your mark.</Text>
      {reviews.map((r, i) => (
        <View key={i} style={[styles.review, i > 0 && styles.line]}>
          <Text style={card.text}>
            <Text style={card.name}>What works well: </Text>
            {r.strengths}
          </Text>
          <Text style={card.text}>
            <Text style={card.name}>What to improve: </Text>
            {r.improve}
          </Text>
          {r.criteria.length > 0 ? <Text style={card.quiet}>{r.criteria.map((c) => `${c.name}: ${peerAnswerLabel(c.answer)}`).join(' · ')}</Text> : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  review: { gap: Space.xs, paddingVertical: Space.xs },
  line: { borderTopWidth: 1, borderTopColor: Maple.border },
});
