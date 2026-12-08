import { Image } from '@/components/picture';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { formatCount } from '@/lib/shorts';

import type { ShortView } from './shorts-data';

import { Brand } from '../palette';
import { Maple } from '@/constants/maple';
import { Overlay } from '@/constants/palette';

const HIGHLIGHT = Maple.warning;
/** The share of a sample picture's height that its painted views and likes take up, at the bottom. */
const PAINTED_COUNTS = 0.14;

/** The big caption painted on a short, with one highlighted phrase. */
export function Caption({ clip, size }: { clip: Pick<ShortView, 'caption'>; size: number }) {
  const line = { fontSize: size, lineHeight: size * 1.15 };
  return (
    <View style={styles.caption}>
      <Text style={[styles.capText, line]}>{clip.caption.lead}</Text>
      <Text style={[styles.capText, styles.capHighlight, line]}>{clip.caption.highlight}</Text>
      <Text style={[styles.capText, line]}>{clip.caption.tail}</Text>
    </View>
  );
}

interface ShortCardProps {
  clip: ShortView;
  active?: boolean;
  /** Plays the clip; a card without it only shows the clip's details. */
  onPress?: () => void;
  /** Crop off the views and likes painted along the bottom of a sample picture, for a page that claims no counts. */
  cropCounts?: boolean;
}

/** One vertical clip in the grid: subject, caption, views and likes, then title and teacher. */
export function ShortCard({ clip, active = false, onPress, cropCounts = false }: ShortCardProps) {
  const body = (
    <>
      {clip.photo ? (
        // The reference frame already carries the subject, caption, views and likes.
        <View style={[styles.frame, styles.photoFrame, active && styles.frameActive]}>
          {cropCounts ? (
            <Image decorative source={clip.photo} style={styles.cropped} contentFit="cover" contentPosition="top" />
          ) : (
            <Image decorative source={clip.photo} style={StyleSheet.absoluteFill} contentFit="cover" />
          )}
        </View>
      ) : (
      <View style={[styles.frame, { backgroundColor: clip.tint || Brand.video }, active && styles.frameActive]}>
        <View style={styles.top}>
          <Text style={styles.subject}>{clip.subject}</Text>
          <Text style={styles.meta}>{clip.meta}</Text>
        </View>
        <Text style={styles.emoji} accessibilityElementsHidden>
          {clip.emoji}
        </Text>
        <Caption clip={clip} size={17} />
        {clip.views != null && clip.likes != null ? (
          <View style={styles.bottom}>
            <Text style={styles.stat}>{`▷ ${formatCount(clip.views)}`}</Text>
            <Text style={styles.stat}>{`♡ ${formatCount(clip.likes)}`}</Text>
          </View>
        ) : null}
      </View>
      )}
      <Text style={styles.title} numberOfLines={1}>
        {clip.title}
      </Text>
      <Text style={styles.teacher} numberOfLines={1}>
        {clip.teacher}
      </Text>
    </>
  );
  // Without a player the card is not a control: its title and teacher are read as they are.
  if (!onPress) return <View style={styles.wrap}>{body}</View>;
  return (
    <Pressable style={styles.wrap} onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: active }} accessibilityLabel={`Play ${clip.title} by ${clip.teacher}`}>
      {body}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { flexGrow: 1, flexBasis: 150, maxWidth: 220, gap: 4 },
  frame: { aspectRatio: 9 / 16, borderRadius: 12, overflow: 'hidden', padding: 10, justifyContent: 'space-between' },
  frameActive: { borderWidth: 3, borderColor: Brand.blue },
  photoFrame: { padding: 0, backgroundColor: Brand.video },
  /** Taller than the frame and pinned to the top, so the frame clips the counts painted along the bottom. */
  cropped: { position: 'absolute', top: 0, left: 0, right: 0, height: `${100 / (1 - PAINTED_COUNTS)}%` },
  top: { gap: 2 },
  subject: { alignSelf: 'flex-start', fontSize: 11, fontWeight: '700', color: Brand.surface, backgroundColor: Overlay.blackA45, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, overflow: 'hidden' },
  meta: { fontSize: 10, color: Overlay.whiteA85 },
  emoji: { position: 'absolute', alignSelf: 'center', top: '22%', fontSize: 64 },
  caption: { gap: 2 },
  capText: { fontWeight: '900', color: Brand.surface, alignSelf: 'flex-start', textShadowColor: Overlay.blackA50, textShadowRadius: 4 },
  capHighlight: { color: Brand.ink, backgroundColor: HIGHLIGHT, paddingHorizontal: 4, textShadowRadius: 0 },
  bottom: { flexDirection: 'row', justifyContent: 'space-between' },
  stat: { fontSize: 11, fontWeight: '600', color: Brand.surface },
  title: { fontSize: 13, fontWeight: '700', color: Brand.ink },
  teacher: { fontSize: 11, color: Brand.muted },
});
