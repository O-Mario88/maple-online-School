/** Links to the other public pages, under the home page of a design build. The real site never loads it. */
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Maple } from '@/constants/maple';
import { PUBLIC_PREVIEWS } from '@/lib/public-previews';

export function DesignFooter() {
  return (
    <View style={styles.footer}>
      <Text style={styles.footNote}>Design preview · sample data. More public pages:</Text>
      <View style={styles.footLinks}>
        {PUBLIC_PREVIEWS.filter((p) => p.href !== '/welcome').map((p) => (
          <Pressable key={p.href} accessibilityRole="link" onPress={() => router.push(p.href)}>
            <Text style={styles.footLink}>{p.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  footer: { marginHorizontal: 20, marginTop: 24, gap: 8 },
  footNote: { fontSize: 12, color: Maple.secondary },
  footLinks: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  footLink: { fontSize: 13, fontWeight: '600', color: Maple.blue },
});
