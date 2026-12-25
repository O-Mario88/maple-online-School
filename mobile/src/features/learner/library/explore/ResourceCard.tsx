/**
 * One resource in Explore books, laid out the same way every time: its cover on the left; subject and class, a title
 * of at most two lines, topic, author and format on the right; one line of rating, views, likes and comments; and a
 * footer with the approval mark, Details (or how far the learner has read) and Save. Long words end in an ellipsis,
 * never break, and the full title is read out with the card.
 */
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Maple, Radii, TypeScale } from '@/constants/maple';
import { formatCount, ratingLabel, statsSpoken } from '@/lib/engagement';
import { cardTitle, formatLine, shortLevel } from '@/lib/library/explore';
import type { ShelfBook } from '@/lib/library/hub';
import type { IconName } from '@/lib/icons';

import { BookCover } from '../cover/BookCover';

/** A card is never drawn narrower than this; the grid drops a column first. */
export const CARD_MIN_WIDTH = 248;
/** The cover's share of the card's width, and its height to width (a portrait book). */
const COVER_SHARE = 0.34;
const COVER_ASPECT = 1.5;
const COVER_MAX = 104;

interface ResourceCardProps {
  b: ShelfBook;
  width: number;
  /** How far the learner has read it (0 to 1), when they have started. */
  progress?: number;
  onOpen: (b: ShelfBook) => void;
  /** Adds it to My Books or takes it out; none hides the button. */
  onSave?: (b: ShelfBook) => void;
  /** The save button opens a box choosing My Books or a collection, so it is named for the book alone. */
  choosesWhere?: boolean;
  /** The book is in one of the learner's collections, which marks the save button as it does for My Books. */
  collected?: boolean;
}

function Stat({ icon, text, tint = Maple.secondary }: { icon: IconName; text: string; tint?: string }) {
  return (
    <View style={styles.stat}>
      <Icon name={icon} size={13} color={tint} />
      <Text style={styles.statText} numberOfLines={1}>
        {text}
      </Text>
    </View>
  );
}

export function ResourceCard({ b, width, progress, onOpen, onSave, choosesWhere = false, collected = false }: ResourceCardProps) {
  const kept = b.saved === true || collected;
  const saveLabel = choosesWhere ? `Save ${b.title}` : b.saved ? `Remove ${b.title} from My Books` : `Save ${b.title} to My Books`;
  const coverW = Math.min(COVER_MAX, Math.round(width * COVER_SHARE));
  const level = shortLevel(b.level);
  const used = b.views > 0 || b.rating > 0;
  const started = progress !== undefined && progress > 0;
  const title = cardTitle(b);
  const spoken = [b.title, b.subject, b.level, b.approved ? 'academically approved' : '', started ? `${Math.round((progress ?? 0) * 100)}% read` : ''].filter(Boolean).join(', ');
  return (
    <View style={[styles.card, { width }]}>
      <Pressable
        onPress={() => onOpen(b)}
        style={({ hovered }: { hovered?: boolean }) => [styles.body, hovered && styles.bodyHover]}
        accessibilityRole="link"
        accessibilityLabel={spoken}>
        <BookCover b={b} width={coverW} height={Math.round(coverW * COVER_ASPECT)} />
        <View style={styles.text}>
          <View style={styles.subjectRow}>
            <Text style={styles.subject} numberOfLines={1}>
              {b.subject}
            </Text>
            {level ? <Text style={styles.level}>{level}</Text> : null}
          </View>
          <Text style={styles.title} numberOfLines={2}>
            {title}
          </Text>
          {b.topic ? (
            <Text style={styles.meta} numberOfLines={1}>
              {b.topic}
            </Text>
          ) : null}
          <Text style={styles.author} numberOfLines={1}>
            {b.uploader}
          </Text>
          <Text style={styles.format} numberOfLines={1}>
            {formatLine(b)}
          </Text>
        </View>
      </Pressable>
      <View style={styles.stats} accessible accessibilityLabel={used ? statsSpoken(b) : 'New on Maple, not yet rated'}>
        {used ? (
          <>
            <Stat icon="star" text={ratingLabel(b.rating)} tint={Maple.warning} />
            <Stat icon="eye" text={formatCount(b.views)} />
            <Stat icon="heart" text={formatCount(b.likes)} />
            <Stat icon="chat" text={formatCount(b.comments)} />
          </>
        ) : (
          <Text style={styles.statText}>New on Maple · not yet rated</Text>
        )}
      </View>
      <View style={styles.foot}>
        {b.approved ? (
          <View style={styles.approved} accessible accessibilityLabel="Academically approved: a reviewer checked it against the curriculum">
            <Icon name="check" size={13} color={Maple.successText} />
            <Text style={styles.approvedText}>Approved</Text>
          </View>
        ) : (
          <View style={styles.approved} />
        )}
        <Pressable onPress={() => onOpen(b)} style={styles.details} accessibilityRole="link" accessibilityLabel={started ? `Continue ${b.title}` : `Details of ${b.title}`} hitSlop={6}>
          <Text style={styles.detailsText}>{started ? `${Math.round((progress ?? 0) * 100)}% read` : 'Details'}</Text>
          <Icon name="arrowRight" size={13} color={Maple.navy} />
        </Pressable>
        {onSave ? (
          <Pressable
            onPress={() => onSave(b)}
            style={[styles.save, kept && styles.saveOn]}
            accessibilityRole="button"
            accessibilityLabel={saveLabel}
            accessibilityState={{ selected: kept }}>
            <Icon name={kept ? 'bookmarkOn' : 'bookmark'} size={16} color={kept ? Maple.white : Maple.navy} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: Radii.panel, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface, overflow: 'hidden' },
  body: { flexDirection: 'row', gap: 12, padding: 16, paddingBottom: 10 },
  bodyHover: { backgroundColor: Maple.subtle },
  text: { flex: 1, minWidth: 0 },
  subjectRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  subject: { ...TypeScale.meta, flex: 1, fontWeight: '600', color: Maple.blue },
  level: { ...TypeScale.meta, fontWeight: '600', color: Maple.secondary },
  title: { ...TypeScale.cardTitle, marginTop: 4, color: Maple.navy, letterSpacing: -0.2 },
  meta: { ...TypeScale.meta, marginTop: 6, color: Maple.secondary },
  author: { ...TypeScale.meta, marginTop: 4, fontWeight: '500', color: Maple.body },
  format: { ...TypeScale.meta, marginTop: 4, fontSize: 12, color: Maple.secondary },
  stats: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: 16, paddingVertical: 10, borderTopWidth: 1, borderTopColor: Maple.border },
  stat: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  statText: { ...TypeScale.meta, fontSize: 12.5, color: Maple.secondary, fontVariant: ['tabular-nums'] },
  foot: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingBottom: 16 },
  approved: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 4 },
  approvedText: { ...TypeScale.meta, fontWeight: '600', color: Maple.successText },
  details: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 32, paddingHorizontal: 4 },
  detailsText: { ...TypeScale.meta, fontWeight: '600', color: Maple.navy },
  save: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center', marginLeft: 4, borderRadius: 8, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  saveOn: { borderColor: Maple.navy, backgroundColor: Maple.navy },
});
