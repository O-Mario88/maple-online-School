import { StyleSheet, Text, View } from 'react-native';

import { Sheet } from '@/components/ui/Sheet';
import { Space } from '@/constants/maple';
import { RACE } from '@/lib/cbc';

import { card } from './work-style';

/** What a teacher looks for, criterion by criterion. */
export function RubricSheet({ visible, title, onClose }: { visible: boolean; title: string; onClose: () => void }) {
  return (
    <Sheet visible={visible} title={title} onClose={onClose}>
      <Text style={card.text}>Your teacher marks each of these. Check your work against them before you submit.</Text>
      {RACE.map((r) => (
        <View key={r.key} style={[card.line, styles.row]}>
          <Text style={card.name}>{r.label}</Text>
          <Text style={card.text}>{r.hint}.</Text>
        </View>
      ))}
    </Sheet>
  );
}

const styles = StyleSheet.create({ row: { gap: Space.xxs, paddingVertical: Space.sm } });
