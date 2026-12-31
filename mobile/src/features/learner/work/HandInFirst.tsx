/** Asks before work is handed in for good, naming what is still blank (approved by Edwin, 31 December 2026). */
import { StyleSheet, Text, View } from 'react-native';

import { Sheet, SheetButton } from '@/components/ui/Sheet';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';

interface HandInFirstProps {
  readonly visible: boolean;
  readonly title: string;
  readonly says: string;
  /** What is blank, as "Not answered yet:" and the names; left out where nothing is. */
  readonly blank?: { readonly lead: string; readonly names: string } | null;
  /** The two ways on, the one suggested first. */
  readonly ways: readonly [HandInWay, HandInWay];
  readonly onClose: () => void;
}

interface HandInWay {
  readonly label: string;
  readonly onPress: () => void;
}

export function HandInFirst({ visible, title, says, blank, ways: [first, second], onClose }: HandInFirstProps) {
  return (
    <Sheet visible={visible} title={title} onClose={onClose}>
      <Text style={styles.says}>{says}</Text>
      {blank ? (
        <View style={styles.note}>
          <Text style={styles.noteText}>
            {`${blank.lead} `}
            <Text style={styles.names}>{blank.names}</Text>
          </Text>
        </View>
      ) : null}
      <SheetButton label={first.label} primary onPress={first.onPress} />
      <SheetButton label={second.label} onPress={second.onPress} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  says: { ...TypeScale.bodySecondary, color: Maple.body },
  note: { padding: Space.sm, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.goldSoft, backgroundColor: Maple.goldTint },
  noteText: { ...TypeScale.bodySecondary, color: Maple.navy },
  names: { fontWeight: '700' },
});
