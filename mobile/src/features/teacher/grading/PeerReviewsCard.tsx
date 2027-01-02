/** What classmates said about the work being marked. The teacher reads it first and can hold any of it back. */
import { StyleSheet, Text, View } from 'react-native';

import { Badge, Button, Type } from '@/components/ui';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { peerAnswerLabel } from '@/features/learner/review/review-live';
import { countOf } from '@/lib/plural';

import type { PeerReviewed } from './grading-data';

interface PeerReviewsCardProps {
  readonly reviewed: PeerReviewed;
  readonly name: string;
  readonly marked: boolean;
  /** Left out where nothing can be decided. */
  readonly onDecide?: (id: number, decision: 'shared' | 'held') => void;
  readonly busy?: boolean;
}

/** Where a review stands, in the teacher's words. */
function standing(r: PeerReviewed['reviews'][number], name: string, marked: boolean): { label: string; tone: 'good' | 'neutral' | 'warning' } {
  if (r.reached) return { label: `${name} can read this`, tone: 'good' };
  if (r.decision === 'held') return { label: 'Held back', tone: 'warning' };
  return marked && r.decision === '' ? { label: 'Came after the mark: share it?', tone: 'warning' } : { label: 'Goes with the mark', tone: 'neutral' };
}

/** What the review says under its label, both read as one. */
function Said({ label, words }: { label: string; words: string }) {
  return (
    <Text style={[TypeScale.body, styles.said]}>
      <Text style={styles.says}>{`${label}: `}</Text>
      {words}
    </Text>
  );
}

export function PeerReviewsCard({ reviewed, name, marked, onDecide, busy = false }: PeerReviewsCardProps) {
  const first = name.split(' ')[0];
  return (
    <View style={styles.card}>
      <Type role="label">Peer Review</Type>
      <Type role="meta">{`${reviewed.given === 0 ? `${first} hasn’t reviewed a classmate yet.` : `${first} has reviewed ${countOf(reviewed.given, 'classmate')}.`}${reviewed.reviews.length === 0 ? ' Nobody has reviewed this work yet.' : ''}`}</Type>
      {reviewed.reviews.map((r) => {
        const at = standing(r, first, marked);
        return (
          <View key={r.id} style={styles.review}>
            <View style={styles.row}>
              <Type role="label">{r.reviewer}</Type>
              <Badge label={at.label} tone={at.tone} />
            </View>
            <Said label="What works well" words={r.strengths} />
            <Said label="What to improve" words={r.improve} />
            {r.criteria.length > 0 ? <Type role="meta">{r.criteria.map((c) => `${c.name}: ${peerAnswerLabel(c.answer)}`).join(' · ')}</Type> : null}
            {onDecide ? (
              <View style={styles.row}>
                {r.decision !== 'held' ? <Button label="Hold back" variant="secondary" compact disabled={busy} onPress={() => onDecide(r.id, 'held')} /> : null}
                {r.decision === 'held' || (marked && !r.reached) ? <Button label={`Share with ${first}`} variant="secondary" compact disabled={busy} onPress={() => onDecide(r.id, 'shared')} /> : null}
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: Space.sm, padding: Space.md, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.border },
  review: { gap: Space.xs, paddingTop: Space.sm, borderTopWidth: 1, borderTopColor: Maple.border },
  said: { color: Maple.body },
  says: { ...TypeScale.label, color: Maple.navy },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.xs },
});
