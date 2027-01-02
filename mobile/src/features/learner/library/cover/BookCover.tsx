/**
 * A book's cover in the Library: a Maple Editions cover drawn for it (a deep ground, the subject's line drawing, the
 * title set in a book serif, MAPLE and the class at the top, MAPLE EDITIONS at the foot), as Edwin's 23 Dec 2026
 * library design draws every book. Uploaded pictures (the sample's were stretched and named the wrong class) are not
 * shown here, so every cover reads the same way and says only what is true of the book.
 */
import { Platform, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg from 'react-native-svg';

import { CoverPalette } from '@/constants/cover-palette';
import { cardTitle, shortLevel } from '@/lib/library/explore';
import type { ShelfType } from '@/lib/library/hub';

import { coverStyle, coverTitleSize } from './cover-style';
import { MOTIF_ART } from './motifs';

/** A book serif for the covers' titles, as printed covers set them. */
export const COVER_SERIF = Platform.select({ ios: 'Georgia', android: 'serif', default: 'Georgia, "Times New Roman", serif' });

/** Under this width a cover is a thumbnail: its drawing and ground, without words too small to read. */
const THUMB_WIDTH = 72;
const LABEL_RATIO = 0.05;
const MIN_LABEL = 7;
/** The foot's words, and a small-caps letter's width (with its tracking) as a share of its size, so they keep to one line. */
const MAPLE_IMPRINT = { head: 'MAPLE', foot: 'MAPLE EDITIONS' } as const;
const CAPS_LETTER = 0.78;

export interface CoverBook {
  id: string;
  title: string;
  subject: string;
  level: string;
  type: ShelfType;
}

interface BookCoverProps {
  b: CoverBook;
  width: number;
  height: number;
  style?: StyleProp<ViewStyle>;
  /** The small capitals at its top and foot: Maple's own, unless the file is a teacher's. */
  imprint?: { readonly head: string; readonly foot: string };
}

export function BookCover({ b, width, height, style, imprint = MAPLE_IMPRINT }: BookCoverProps) {
  const box = [styles.box, { width, height }, style];
  const look = coverStyle(b);
  const Art = MOTIF_ART[look.motif];
  const thumb = width < THUMB_WIDTH;
  const label = Math.max(MIN_LABEL, Math.round(width * LABEL_RATIO));
  const words = cardTitle(b);
  const title = coverTitleSize(words, width);
  const pad = Math.round(width * 0.08);
  const foot = Math.min(label, Math.floor((width - pad * 2) / (imprint.foot.length * CAPS_LETTER)));
  const level = shortLevel(b.level) || '•';
  return (
    <View style={[box, { backgroundColor: look.ground }]} accessible={false} importantForAccessibility="no-hide-descendants" aria-hidden>
      {thumb ? (
        <View style={styles.thumbArt}>
          <Svg width={width * 0.8} height={width * 0.8} viewBox="0 0 100 100">
            <Art c={look.accent} g={look.ground} />
          </Svg>
        </View>
      ) : (
        <View style={[styles.fill, { padding: pad }]}>
          <View style={[styles.topRow, { borderBottomColor: look.accent }]}>
            <Text style={[styles.label, { fontSize: label }]}>{imprint.head}</Text>
            <Text style={[styles.label, { fontSize: label, color: look.accent }]}>{level}</Text>
          </View>
          <Text style={[styles.label, styles.subject, { fontSize: label, color: look.accent }]} numberOfLines={1}>
            {b.subject.toUpperCase()}
          </Text>
          <Text style={[styles.title, { fontSize: title, lineHeight: Math.round(title * 1.08) }]} numberOfLines={4}>
            {words}
          </Text>
          <View style={styles.art}>
            <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet">
              <Art c={look.accent} g={look.ground} />
            </Svg>
          </View>
          <View style={[styles.foot, { borderTopColor: look.accent }]}>
            <Text style={[styles.label, { fontSize: foot }]} numberOfLines={1}>
              {imprint.foot}
            </Text>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { overflow: 'hidden', borderRadius: 8 },
  fill: { flex: 1 },
  thumbArt: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', paddingBottom: 3, borderBottomWidth: StyleSheet.hairlineWidth },
  label: { fontWeight: '700', letterSpacing: 1, color: CoverPalette.label },
  subject: { marginTop: 6 },
  title: { marginTop: 3, fontFamily: COVER_SERIF, fontWeight: '700', color: CoverPalette.ink },
  art: { flex: 1, minHeight: 0, marginVertical: 6 },
  foot: { paddingTop: 3, borderTopWidth: StyleSheet.hairlineWidth },
});
