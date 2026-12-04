/**
 * The photo panel beside the sign-in and sign-up forms, the same on both pages but for its greeting
 * ("Welcome back" on sign-in, "Join Maple" on sign-up): four promises, Maple's own words and its reach, counted from the database. Positions are the sign-up
 * reference's pixels; the photo ships with every build (assets/images/auth).
 */
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Image } from '@/components/picture';
import { Maple } from '@/constants/maple';
import { Overlay, Palette } from '@/constants/palette';
import { Brand } from '@/features/public/palette';
import type { IconName } from '@/lib/icons';

import { useReachStats } from './reach';

const PHOTO = require('@/assets/images/auth/join-panel.jpg') as number;
const FACE = require('@/assets/images/auth/join-face.png') as number;

/** The reference's panel: 1162 × 927, with the form card over its right half. */
export const JOIN_PANEL = { width: 1162, height: 927 } as const;

const PROMISES: readonly { icon: IconName; title: string; body: string }[] = [
  { icon: 'shield', title: 'Access books\nand resources', body: 'Learn anytime, anywhere' },
  { icon: 'lock', title: 'Join live classes\nand tutoring', body: 'Learn with expert teachers' },
  { icon: 'people', title: 'Track your progress', body: 'See your growth and achievements' },
  { icon: 'globe', title: 'Built for everyone', body: 'Learners, parents, teachers\nand schools' },
];
const DARK = Maple.navy;

/** The greeting for each page, its last word in Maple blue. */
const GREETING = { 'sign-in': ['Welcome ', 'back'], 'sign-up': ['Join ', 'Maple'] } as const;

interface JoinPanelProps {
  /** The form beside the panel. */
  page: keyof typeof GREETING;
}

export function JoinPanel({ page }: JoinPanelProps) {
  const [lead, accent] = GREETING[page];
  const stats = useReachStats();
  return (
    <View style={styles.panel}>
      <Image decorative source={PHOTO} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="left" />
      <Text style={styles.join} accessibilityRole="header">
        {lead}
        <Text style={styles.accent}>{accent}</Text>
      </Text>
      <Text style={styles.sub}>{'Quality education.\nReal progress.\nA brighter future.'}</Text>
      <View style={styles.promises}>
        {PROMISES.map((p) => (
          <View key={p.title} style={styles.promise}>
            <View style={styles.circle}>
              <Icon name={p.icon} size={26} color={DARK} />
            </View>
            <View>
              <Text style={styles.promiseTitle}>{p.title}</Text>
              <Text style={styles.promiseBody}>{p.body}</Text>
            </View>
          </View>
        ))}
      </View>
      <View style={styles.quote}>
        <Image decorative source={FACE} style={styles.face} contentFit="cover" />
        <Text style={styles.mark}>“</Text>
        <View style={styles.quoteBody}>
          <Text style={styles.quoteText}>“Maple brings live classes, books and progress reports together, so learning is easier for every child.”</Text>
          <Text style={styles.quoteBy}>— Maple Online School</Text>
        </View>
      </View>
      <View style={styles.stats}>
        {stats.map((s, i) => (
          <View key={s.label} style={[styles.stat, i > 0 && styles.statRule]}>
            <Icon name={s.icon} size={30} color={DARK} />
            {s.value ? <Text style={styles.statValue}>{s.value}</Text> : null}
            <Text style={styles.statLabel}>{s.label}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { width: JOIN_PANEL.width, height: JOIN_PANEL.height, overflow: 'hidden', borderBottomLeftRadius: 14, borderBottomRightRadius: 14, backgroundColor: Palette.blue950h },
  join: { position: 'absolute', left: 35, top: 86, fontSize: 64, lineHeight: 74, fontWeight: '800', color: Brand.surface, letterSpacing: -1.6 },
  // A light Maple blue, so the second word reads on the photo's dark hair and shadow.
  accent: { color: Maple.blueLine },
  sub: { position: 'absolute', left: 38, top: 172, fontSize: 24, lineHeight: 31.5, color: Maple.blueSoft },
  promises: { position: 'absolute', left: 41, top: 291, gap: 26 },
  promise: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  circle: { width: 57, height: 57, alignItems: 'center', justifyContent: 'center', borderRadius: 29, backgroundColor: Brand.surface },
  promiseTitle: { fontSize: 16.5, lineHeight: 21, fontWeight: '700', color: Brand.surface },
  promiseBody: { marginTop: 3, fontSize: 14.5, lineHeight: 19, color: Maple.blueLine },
  quote: { position: 'absolute', left: 36, top: 672, width: 372, height: 117, borderRadius: 14, borderWidth: 1, borderColor: Overlay.whiteA70, backgroundColor: Overlay.tintF0F4FAA88 },
  face: { position: 'absolute', left: 14, top: 12, width: 66, height: 66, borderRadius: 33, backgroundColor: Maple.blueLine },
  mark: { position: 'absolute', left: 99, top: 4, fontSize: 40, fontWeight: '800', color: Maple.blue },
  quoteBody: { position: 'absolute', left: 127, top: 20, width: 232 },
  quoteText: { fontSize: 14, lineHeight: 20.5, color: DARK },
  quoteBy: { marginTop: 8, fontSize: 12.5, color: Maple.body },
  stats: { position: 'absolute', left: 14, top: 806, width: 600, height: 100, flexDirection: 'row', alignItems: 'center' },
  stat: { flex: 1, alignItems: 'center', gap: 4 },
  statRule: { borderLeftWidth: 1, borderLeftColor: Overlay.tint0F1B3DA18 },
  statValue: { marginTop: 4, fontSize: 18.5, fontWeight: '800', color: DARK },
  statLabel: { fontSize: 14, lineHeight: 18, color: DARK, textAlign: 'center' },
});
