/**
 * The reader's head, drawn by both the sample reader (ReaderBody.tsx) and the reader on real data
 * (LiveBookOpen.tsx): cover, title, format, reading progress and the book's actions. It lives apart so a
 * deployment build that draws the head on real data doesn't carry the sample reader with it.
 */
import { Image, type Picture } from '@/components/picture';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Maple } from '@/constants/maple';
import { Overlay } from '@/constants/palette';

import { EnvironmentArt } from './ReaderArt';

export const INK = Maple.navy;
export const NAVY = Maple.blueHover;
export const BODY = Maple.body;
export const BLUE = Maple.blue;
export const LINE = Maple.blueSelected;
export const WHITE = Maple.surface;

/** The cover: the book's own cover image, or the drawn landscape with the title over the sky. */
function BookCover({ title, level, phone, cover, drawn }: { title: string; level: string; phone: boolean; cover: Picture; drawn: boolean }) {
  const w = phone ? 92 : 132;
  const h = phone ? 74 : 106;
  if (!drawn) return <Image source={cover} style={[styles.cover, phone && styles.coverPhone]} contentFit="cover" accessibilityLabel={`${title} cover`} />;
  return (
    <View style={[styles.cover, phone && styles.coverPhone]} accessible accessibilityLabel={`${title} cover`}>
      <EnvironmentArt width={w} height={h} />
      <View style={styles.coverText}>
        <Text style={[styles.coverTitle, phone && styles.coverTitlePhone]}>{title.replace(' ', '\n')}</Text>
        <Text style={[styles.coverLevel, phone && styles.coverLevelPhone]}>{level}</Text>
      </View>
    </View>
  );
}

interface BookHeadProps {
  cover: Picture;
  /** Draw the landscape cover with the title on it. */
  drawn?: boolean;
  title: string;
  level: string;
  /** "Subject  •  Level"; left out when empty. */
  sub: string;
  /** Who uploaded it (and its figures, where they are kept). */
  byline: ReactNode;
  format: string;
  progress: number;
  /** The line under the progress bar. */
  note: string;
  actions: ReactNode;
  phone: boolean;
  /** Drawn over the head, e.g. its menu. */
  children?: ReactNode;
}

/** The reader's head: cover, title, format, reading progress and the book's actions. */
export function BookHead({ cover, drawn = false, title, level, sub, byline, format, progress, note, actions, phone, children }: BookHeadProps) {
  return (
    <View style={[styles.top, phone && styles.topPhone]}>
      <View style={styles.topMain}>
        <BookCover title={title} level={level} phone={phone} cover={cover} drawn={drawn} />
        <View style={styles.flex}>
          <Text style={[styles.bookTitle, phone && styles.bookTitlePhone]}>{title}</Text>
          {sub ? <Text style={styles.bookSub}>{sub}</Text> : null}
          {byline}
          <View style={styles.inline}>
            <View style={styles.formatPill}>
              <Text style={styles.formatText}>{format}</Text>
            </View>
          </View>
        </View>
      </View>
      <View style={[styles.progressBox, phone && styles.progressPhone]}>
        <Text style={styles.progressLabel}>Reading Progress</Text>
        <View style={styles.inline}>
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${progress}%` }]} />
          </View>
          <Text style={styles.pct}>{`${progress}%`}</Text>
        </View>
        <Text style={styles.synced}>{note}</Text>
      </View>
      <View style={[styles.inline, phone && styles.actionsPhone]}>{actions}</View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 22, padding: 12, borderRadius: 14, backgroundColor: WHITE, borderWidth: 1, borderColor: LINE },
  topPhone: { flexDirection: 'column', alignItems: 'stretch', gap: 12 },
  topMain: { flexDirection: 'row', alignItems: 'center', gap: 20, flex: 1, minWidth: 0 },
  cover: { width: 132, height: 106, borderRadius: 10, overflow: 'hidden' },
  coverText: { position: 'absolute', left: 0, right: 0, top: 6, alignItems: 'center' },
  coverTitle: { fontSize: 17, lineHeight: 18, fontWeight: '900', color: Maple.blueHover, textAlign: 'center', textShadowColor: Overlay.whiteA90, textShadowRadius: 4 },
  coverTitlePhone: { fontSize: 12, lineHeight: 13 },
  coverLevel: { marginTop: 2, fontSize: 11, fontWeight: '800', color: Maple.blue, textShadowColor: Overlay.whiteA90, textShadowRadius: 3 },
  coverLevelPhone: { fontSize: 9 },
  coverPhone: { width: 92, height: 74 },
  bookTitle: { fontSize: 27, fontWeight: '800', color: NAVY, letterSpacing: -0.4 },
  bookTitlePhone: { fontSize: 22 },
  bookSub: { marginTop: 2, marginBottom: 8, fontSize: 16, color: NAVY },
  formatPill: { marginLeft: 6, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 12, backgroundColor: Maple.blueSelected },
  formatText: { fontSize: 13, fontWeight: '600', color: BLUE },
  progressBox: { width: 270, gap: 8 },
  progressPhone: { width: 'auto' },
  progressLabel: { fontSize: 14, fontWeight: '600', color: NAVY },
  track: { flex: 1, height: 9, borderRadius: 5, backgroundColor: Maple.blueSelected, overflow: 'hidden' },
  fill: { height: 9, borderRadius: 5, backgroundColor: BLUE },
  pct: { width: 44, textAlign: 'right', fontSize: 15, fontWeight: '700', color: NAVY },
  synced: { fontSize: 11, color: BODY },
  actionsPhone: { alignSelf: 'stretch' },
});
