/** On a learner's own work: that classmates will read it, and the way to read theirs once it is due. */
import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Maple, Space } from '@/constants/maple';
import { card } from '@/features/learner/work/work-style';
import { WorkButton } from '@/features/learner/work/WorkButton';
import { whenText } from '@/features/learner/work/workspace';

import { type ReviewPageData, usePeerReview } from './review-live';

/** What the card says, and whether there is a classmate's work to open. */
export function reviewWords(page: Pick<ReviewPageData, 'wait' | 'given' | 'wanted' | 'opens_at'>): { readonly text: string; readonly open: boolean } {
  switch (page.wait) {
    case 'hand_in':
      return { text: 'Once this is due, two classmates read your typed work and you read theirs. No names are shown.', open: false };
    case 'due':
      return { text: `Your work is in. Classmates’ work opens ${page.opens_at ? whenText(page.opens_at) : 'once it is due'}. No names are shown.`, open: false };
    case 'nobody':
      return { text: 'There is no classmate’s typed work to read yet.', open: false };
    case 'finished':
      return { text: 'You have reviewed your classmates’ work. Thank you.', open: false };
    default:
      return { text: page.given > 0 ? `${page.given} of ${page.wanted} reviewed. One more to read.` : 'Your classmates’ work is ready to read. Say what works well and what to improve.', open: true };
  }
}

export function ReviewCard({ id }: { id: string }) {
  const { data } = usePeerReview(id);
  if (!data) return null;
  const { text, open } = reviewWords(data);
  return (
    <View style={[card.card, styles.card]}>
      <View style={styles.words}>
        <Icon name="people" size={20} color={Maple.blue} />
        <View style={card.grow}>
          <Text style={card.name}>Peer review</Text>
          <Text style={card.text}>{text}</Text>
        </View>
      </View>
      {open ? <WorkButton label={data.given > 0 || data.work ? 'Continue reviewing' : 'Review a classmate’s work'} look="smallMain" onPress={() => router.push({ pathname: '/learn/assignments/[id]/review', params: { id } })} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.sm },
  words: { flexGrow: 1, flexShrink: 1, flexBasis: 240, minWidth: 220, flexDirection: 'row', alignItems: 'center', gap: Space.sm },
});
