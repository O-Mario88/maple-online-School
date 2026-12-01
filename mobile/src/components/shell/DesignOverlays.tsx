import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Spacing, type Theme, Type } from '@/constants/theme';
import { useStyles } from '@/hooks/use-styles';
import { mockApi } from '@/lib/mock';

/**
 * Design builds only: the offline-sync notice, as a slim strip in the layout (above the tab bar)
 * so it never covers a page's title or content. The real app, even with design data, has real
 * connectivity, so it never shows this made-up state.
 */
export function OfflineStrip() {
  const { styles, theme } = useStyles(makeStyles);
  const mock = useMemo(() => mockApi(), []);
  if (!mock || mock.shared.sync.online) return null;
  const s = mock.shared.sync;
  return (
    <View style={styles.strip} accessibilityRole="text" accessibilityLabel={`Offline. ${s.waiting} changes waiting to sync.`}>
      <Icon name="download" size={13} color={theme.warning} />
      <Text style={styles.stripText} numberOfLines={1}>{`Offline · ${s.waiting} to sync · last ${s.lastSynced}`}</Text>
    </View>
  );
}

function makeStyles(t: Theme) {
  return StyleSheet.create({
    strip: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: Spacing.one,
      paddingHorizontal: Spacing.three,
      paddingVertical: 6,
      backgroundColor: t.warningSoft,
    },
    stripText: { ...Type.caption, color: t.warning, fontWeight: '600' },
  });
}
