/**
 * One book in the library, in the bookshop layout Edwin chose on 25 Dec 2026, without its prices: a large cover on the
 * left (with a ribbon when it is a teacher's pick or among the most read), then the title, the subject and class, the
 * rating (one star and its number), and at the foot a dark button that opens the book or the notes in Maple's reader at once, beside a heart that
 * keeps it in My Books. A grid card names the topic too; a list row adds who uploaded it and its format.
 */
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { ControlHeight, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import { formatCount, ratingLabel } from '@/lib/engagement';
import { openLabel } from '@/lib/library/catalogue';
import { cardTitle, formatLine, shortLevel } from '@/lib/library/explore';
import type { ShelfBook } from '@/lib/library/hub';

import { BookCover } from '../cover/BookCover';

/** A grid card is never drawn narrower than this; the grid drops a column first. */
export const CARD_MIN_WIDTH = 320;
/** The cover's share of a grid card's width, its least and most width, and its height to width (a portrait book). */
const COVER_SHARE = 0.36;
const COVER_MIN = 96;
const COVER_MAX = 150;
const COVER_LIST = 104;
const COVER_ASPECT = 1.45;
const STAR_SIZE = 14;

export type CardLayout = 'grid' | 'list';

interface ResourceCardProps {
  b: ShelfBook;
  width: number;
  layout?: CardLayout;
  /** How far the learner has read it (0 to 1), when they have started. */
  progress?: number;
  /** A word on the cover: "Teacher’s pick" or "Most read". */
  ribbon?: string;
  onOpen: (b: ShelfBook) => void;
  /** Adds it to My Books or takes it out; none hides the heart. */
  onSave?: (b: ShelfBook) => void;
  /** The heart opens a box choosing My Books or a collection, so it is named for the book alone. */
  choosesWhere?: boolean;
  /** The book is in one of the learner's collections, which fills the heart as My Books does. */
  collected?: boolean;
  /** Shows the Approved mark; off when every book on the shelf is approved and the mark would tell them nothing apart. */
  markApproved?: boolean;
}

/** One star and the rating's number, as a bookshop shows it: five full stars on nearly every book told them nothing apart. */
function Rating({ b }: { b: ShelfBook }) {
  const rated = b.rating > 0;
  const views = `${formatCount(b.views)} ${b.views === 1 ? 'view' : 'views'}`;
  return (
    <View style={styles.stars} accessible accessibilityLabel={rated ? `Rated ${ratingLabel(b.rating)} out of 5, ${views}` : 'Not yet rated'}>
      <Icon name={rated ? 'starFill' : 'star'} size={STAR_SIZE} color={rated ? Maple.warning : Maple.faint} />
      {rated ? <Text style={styles.ratingNumber}>{ratingLabel(b.rating)}</Text> : null}
      <Text style={styles.starsText} numberOfLines={1}>
        {rated ? views : 'Not yet rated'}
      </Text>
    </View>
  );
}

export function ResourceCard({ b, width, layout = 'grid', progress, ribbon, onOpen, onSave, choosesWhere = false, collected = false, markApproved = true }: ResourceCardProps) {
  const kept = b.saved === true || collected;
  const saveLabel = choosesWhere ? `Save ${b.title}` : b.saved ? `Remove ${b.title} from My Books` : `Save ${b.title} to My Books`;
  const list = layout === 'list';
  const coverW = list ? COVER_LIST : Math.max(COVER_MIN, Math.min(COVER_MAX, Math.round(width * COVER_SHARE)));
  const level = shortLevel(b.level);
  const started = progress !== undefined && progress > 0;
  const pct = Math.round((progress ?? 0) * 100);
  const open = openLabel(b.type, started);
  return (
    <View style={[styles.card, { width }]}>
      {/* The cover opens the book too; the link beside it names it for a screen reader, so the cover stays silent;
          its ribbon, which nothing else says, is read. */}
      <View style={styles.coverPress}>
        <Pressable testID="book-cover" onPress={() => onOpen(b)} accessible={false} focusable={false} aria-hidden>
          <BookCover b={b} width={coverW} height={Math.round(coverW * COVER_ASPECT)} />
        </Pressable>
        {ribbon ? (
          <View pointerEvents="none" style={[styles.ribbon, ribbon === 'Most read' && styles.ribbonWarm]}>
            <Text style={styles.ribbonText} numberOfLines={1}>
              {ribbon}
            </Text>
          </View>
        ) : null}
      </View>
      <View style={styles.side}>
        <Pressable
          onPress={() => onOpen(b)}
          style={({ hovered }: { hovered?: boolean }) => [styles.info, hovered && styles.infoHover]}
          // Read by the words it shows (title, subject and class, rating, Approved, how far read), so voice control finds it by them.
          accessibilityRole="link">
          <Text style={styles.title} numberOfLines={2}>
            {cardTitle(b)}
          </Text>
          <Text style={styles.subject} numberOfLines={1}>
            {level ? `${b.subject} · ${level}` : b.subject}
          </Text>
          {b.topic ? (
            <Text style={styles.meta} numberOfLines={1}>
              {b.topic}
            </Text>
          ) : null}
          {list ? (
            <Text style={styles.meta} numberOfLines={1}>
              {b.uploader}
            </Text>
          ) : null}
          <Rating b={b} />
          {list ? (
            <Text style={styles.meta} numberOfLines={1}>
              {formatLine(b)}
            </Text>
          ) : null}
          {b.approved && markApproved ? (
            <View style={styles.approved} accessible accessibilityLabel="Academically approved: a reviewer checked it against the curriculum">
              <Icon name="check" size={13} color={Maple.successText} />
              <Text style={styles.approvedText}>Approved</Text>
            </View>
          ) : null}
          {started ? (
            <View style={styles.progress}>
              <View style={styles.track}>
                <View style={[styles.fill, { width: `${pct}%` }]} />
              </View>
              <Text style={styles.progressText}>{`${pct}% read`}</Text>
            </View>
          ) : null}
        </Pressable>
        <View style={styles.actions}>
          <Pressable
            onPress={() => onOpen(b)}
            style={({ hovered, pressed }: { hovered?: boolean; pressed?: boolean }) => [styles.open, (hovered || pressed) && styles.openHover]}
            accessibilityRole="button"
            accessibilityLabel={`${open} ${b.title}`}>
            <Text style={styles.openText}>{open}</Text>
          </Pressable>
          {onSave ? (
            <Pressable
              onPress={() => onSave(b)}
              style={[styles.heart, kept && styles.heartOn]}
              accessibilityRole="button"
              accessibilityLabel={saveLabel}
              accessibilityState={{ selected: kept }}>
              <Icon name={kept ? 'heartFill' : 'heart'} size={18} color={Maple.navy} />
            </Pressable>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', gap: Space.md, padding: Space.md, borderRadius: Radii.card, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  coverPress: { alignSelf: 'flex-start' },
  ribbon: { position: 'absolute', top: 10, left: -6, maxWidth: '100%', paddingHorizontal: Space.xs, paddingVertical: 3, borderTopRightRadius: 6, borderBottomRightRadius: 6, backgroundColor: Maple.navy },
  // The darker amber, so the small white word reaches 4.5:1 (axe's colour-contrast on the real build).
  ribbonWarm: { backgroundColor: Maple.warningText },
  ribbonText: { ...TypeScale.meta, fontSize: 11, lineHeight: 14, fontWeight: '700', color: Maple.white },
  side: { flex: 1, minWidth: 0, justifyContent: 'space-between', gap: Space.sm },
  info: { gap: 6, borderRadius: Radii.control },
  infoHover: { opacity: 0.85 },
  title: { ...TypeScale.cardTitle, fontSize: 17, lineHeight: 23, fontWeight: '700', color: Maple.navy, letterSpacing: -0.2 },
  subject: { ...TypeScale.meta, fontWeight: '600', color: Maple.blue },
  meta: { ...TypeScale.meta, color: Maple.secondary },
  stars: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  ratingNumber: { ...TypeScale.meta, fontSize: 12.5, fontWeight: '700', color: Maple.navy, fontVariant: ['tabular-nums'] },
  starsText: { ...TypeScale.meta, flexShrink: 1, fontSize: 12.5, color: Maple.secondary, fontVariant: ['tabular-nums'] },
  approved: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  approvedText: { ...TypeScale.meta, fontWeight: '600', color: Maple.successText },
  progress: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  track: { flex: 1, height: 4, borderRadius: 2, overflow: 'hidden', backgroundColor: Maple.blueSoft },
  fill: { height: 4, backgroundColor: Maple.blue },
  progressText: { ...TypeScale.meta, fontSize: 12, fontWeight: '600', color: Maple.navy },
  actions: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  open: { minWidth: 96, height: ControlHeight.standard, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Space.lg, borderRadius: Radii.control, backgroundColor: Maple.navy },
  openHover: { opacity: 0.9 },
  openText: { ...TypeScale.button, color: Maple.white },
  heart: { width: ControlHeight.standard, height: ControlHeight.standard, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.control, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  heartOn: { borderColor: Maple.blueSelected, backgroundColor: Maple.blueSelected },
});
