import { StyleSheet, Text, View } from 'react-native';

import { Image, type Picture } from '@/components/picture';
import { Maple } from '@/constants/maple';
import { HIDDEN } from '@/lib/hidden';

import { WHITE } from './tokens';

/** A navy circle with a white initial (the admin's avatar in the onboarding reference). */
export function Initial({ letter, size }: { letter: string; size: number }) {
  return (
    <View style={[styles.initial, { width: size, height: size, borderRadius: size / 2 }]}>
      <Text style={[styles.initialText, { fontSize: size * 0.42 }]}>{letter}</Text>
    </View>
  );
}

/** A person's round photo, or their initial when they have none. Decorative: their name is written beside it. */
export function FacePhoto({ source, name, size }: { source: Picture; name: string; size: number }) {
  if (source) return <Image decorative source={source} style={{ width: size, height: size, borderRadius: size / 2 }} contentFit="cover" />;
  return (
    <View {...HIDDEN}>
      <Initial letter={(name.trim()[0] ?? '').toUpperCase()} size={size} />
    </View>
  );
}

const styles = StyleSheet.create({
  initial: { alignItems: 'center', justifyContent: 'center', backgroundColor: Maple.blueHover },
  initialText: { color: WHITE, fontWeight: '700' },
});
