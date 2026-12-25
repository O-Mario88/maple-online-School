import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Maple } from '@/constants/maple';
import { Elevation } from '@/constants/theme';

/** Space between the floating bar and the phone's edges. */
const EDGE = 12;
/** The bar's own height of padding above and below its tabs. */
const INSET = 8;

/**
 * The phone tab bar's frame for every portal (Edwin's mobile menu standard, 15 Dec 2026): a white, rounded bar
 * with a soft shadow that floats a little above the bottom of the page, on the page's own background. Users & Growth's
 * pages have it navy and edge to edge, as their references draw it (21 Dec 2026).
 */
export function FloatingTabBar({ canvas, navy = false, children }: { canvas: string; navy?: boolean; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  if (navy) {
    return (
      <View role="navigation" accessibilityLabel="Main menu">
        <View style={[styles.navy, { paddingBottom: insets.bottom }]} accessibilityRole="tablist">
          {children}
        </View>
      </View>
    );
  }
  return (
    <View style={[styles.dock, { backgroundColor: canvas, paddingBottom: Math.max(insets.bottom, EDGE) }]} role="navigation" accessibilityLabel="Main menu">
      <View style={styles.bar} accessibilityRole="tablist">
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  navy: { flexDirection: 'row', alignItems: 'center', backgroundColor: Maple.navyDeep, paddingHorizontal: 4 },
  dock: { paddingHorizontal: EDGE, paddingTop: INSET },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Maple.surface,
    borderRadius: 28,
    paddingVertical: INSET,
    paddingHorizontal: 4,
    ...Elevation.floating,
  },
});
