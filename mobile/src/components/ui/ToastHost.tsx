import { useSyncExternalStore } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { currentToast, subscribeToast } from '@/lib/toast';
import { Maple } from '@/constants/maple';
import { Overlay } from '@/constants/palette';

/** Shows the app-wide toast above everything; mounted once in the root layout. */
export function ToastHost() {
  const text = useSyncExternalStore(subscribeToast, currentToast, currentToast);
  if (!text) return null;
  return (
    <View style={styles.wrap} pointerEvents="none" accessibilityLiveRegion="polite">
      <Text style={styles.text}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 16, right: 16, bottom: 96, alignItems: 'center', zIndex: 1000 },
  text: { maxWidth: 520, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, backgroundColor: Overlay.tint0B1424A92, fontSize: 13, color: Maple.surface, textAlign: 'center', overflow: 'hidden' },
});
