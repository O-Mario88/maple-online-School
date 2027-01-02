/** The pages of working the next message carries, above the box it is written in: each can be taken out before it is sent. */
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { Maple, Radii, Space, TypeScale } from '@/constants/maple';

import type { SquadState } from './useSquad';

export function PagesToSend({ s }: { s: SquadState }) {
  if (s.pages.length === 0) return null;
  return (
    <View style={styles.tray}>
      <View style={styles.pages}>
        {s.pages.map((p, i) => (
          <View key={p.uri} style={styles.page}>
            {p.type === 'application/pdf' ? (
              <>
                <Icon name="doc" size={22} color={Maple.errorText} />
                <Text style={styles.name} numberOfLines={2}>
                  {p.name}
                </Text>
              </>
            ) : (
              <Image source={{ uri: p.uri }} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityLabel={`Page ${i + 1} to send`} />
            )}
            <Pressable style={styles.drop} onPress={() => s.dropPage(p.uri)} disabled={s.sending} accessibilityRole="button" accessibilityLabel={`Take out page ${i + 1}`} hitSlop={8}>
              <Icon name="close" size={13} color={Maple.white} />
            </Pressable>
          </View>
        ))}
      </View>
      <Text style={styles.small} accessibilityLiveRegion="polite">
        {s.sending ? 'Sending…' : `${s.pages.length === 1 ? '1 page' : `${s.pages.length} pages`} ready. Add a few words if you like, then send.`}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tray: { gap: Space.xs, marginTop: Space.sm, padding: Space.sm, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.blueSoft },
  pages: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs },
  page: { width: 68, height: 88, alignItems: 'center', justifyContent: 'center', gap: 2, padding: 4, borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface, overflow: 'hidden' },
  name: { fontSize: 10, lineHeight: 12, textAlign: 'center', color: Maple.body },
  drop: { position: 'absolute', top: 4, right: 4, width: 22, height: 22, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: Maple.navy },
  small: { ...TypeScale.meta, color: Maple.body },
});
