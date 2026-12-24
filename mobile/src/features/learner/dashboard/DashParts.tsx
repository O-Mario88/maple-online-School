import { StyleSheet, Text, View } from 'react-native';

import type { MockData } from '@/mock';
import { Maple } from '@/constants/maple';
import { Overlay, Palette } from '@/constants/palette';

export type Dash = MockData['learner']['dashboard'];

/** The soft white card the dashboard reference uses everywhere. */
export const panel = { borderRadius: 14, backgroundColor: Maple.surface, shadowColor: Palette.blue950j, shadowOpacity: 0.06, shadowRadius: 14, shadowOffset: { width: 0, height: 4 } } as const;

export function Bar({ value, color = Maple.success, track = Overlay.whiteA35, height = 6, testID }: { value: number; color?: string; track?: string; height?: number; testID?: string }) {
  // Nothing out of nothing is no progress: the bar is empty where no target is set.
  const share = Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
  return (
    <View style={{ height, borderRadius: height / 2, backgroundColor: track, overflow: 'hidden' }}>
      <View testID={testID} style={{ width: `${Math.round(share * 100)}%`, height, borderRadius: height / 2, backgroundColor: color }} />
    </View>
  );
}

export function LiveBadge({ text }: { text: string }) {
  return (
    <View style={styles.liveBadge}>
      <Text style={styles.liveBadgeText}>{`▸ ${text}`}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  liveBadge: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 5, backgroundColor: Maple.error },
  liveBadgeText: { fontSize: 10.5, fontWeight: '700', color: Maple.surface },
});
