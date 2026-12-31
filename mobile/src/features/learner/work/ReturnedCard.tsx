/** What the teacher asked to be changed, while the learner has their work back. */
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Maple } from '@/constants/maple';

import { card } from './work-style';
import { type WorkPage, whenText } from './workspace';

export function ReturnedCard({ returned }: { returned: NonNullable<WorkPage['returned']> }) {
  return (
    <View style={[card.card, styles.returned]}>
      <View style={card.row}>
        <Icon name="undo" size={20} color={Maple.blue} />
        <Text style={[card.title, card.grow]} accessibilityRole="header">
          Your teacher asked for changes
        </Text>
      </View>
      <Text style={card.text}>{returned.note}</Text>
      <Text style={card.quiet}>{`Hand it in again by ${whenText(returned.hand_in_by)}. It has no mark yet, and this doesn’t count against you.`}</Text>
    </View>
  );
}

const styles = StyleSheet.create({ returned: { borderColor: Maple.blueLine, backgroundColor: Maple.blueSoft } });
