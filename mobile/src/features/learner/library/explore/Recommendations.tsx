/**
 * Recommended for you (Edwin's audit, P2, 25 Dec 2026): cards that say who or what recommends the study, why, what to
 * do and how the learner will know they have improved, with Start and Save for later. Teachers' tasks come first, then
 * the topics the learner's marked work shows as weak. The section is drawn only when there is something to recommend.
 * Each card is slim, with the book's cover, its title and the reason; what to do opens on press, so the books below are
 * not pushed off the first screen (Edwin's review, 30 Dec 2026).
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { ControlHeight, Maple, Radii, Space, TypeScale } from '@/constants/maple';
import type { ShelfBook } from '@/lib/library/hub';
import type { StudyCard } from '@/lib/library/recommend';

import { rowColumns } from '@/lib/library/catalogue';

import { BookCover } from '../cover/BookCover';
import { GRID_GAP } from './Catalogue';
import { SectionHead } from './ContinueReading';

/** The narrowest a recommendation card is drawn. */
const CARD_MIN = 300;
/** The cover beside a recommendation: small, so the card stays one slim row. */
const COVER_W = 56;
const COVER_H = 80;
/** Below this width the save button drops its words and keeps its icon, so the buttons stay on one line. */
const COMPACT_WIDTH = 380;
const MAX_COLUMNS = 3;

interface CardProps {
  card: StudyCard;
  width: number;
  book?: ShelfBook;
  onOpenBook: (id: string) => void;
  onOpened?: (id: string) => void;
  onSave?: (b: ShelfBook) => void;
}

function StudyCardView({ card, width, book, onOpenBook, onOpened, onSave }: CardProps) {
  const start = () => {
    onOpened?.(card.id);
    if (card.link) router.push(card.link as never);
    else if (card.bookId) onOpenBook(card.bookId);
  };
  const canStart = Boolean(card.link || card.bookId);
  const [open, setOpen] = useState(false);
  const plan = card.steps.length > 0 || card.check !== undefined;
  const name = book?.title ?? card.title;
  return (
    <View style={[styles.card, { width }]}>
      <View style={styles.top}>
        {book ? (
          <BookCover b={book} width={COVER_W} height={COVER_H} />
        ) : (
          <View style={styles.tile}>
            <Icon name="target" size={22} color={Maple.blue} />
          </View>
        )}
        <View style={styles.body}>
          <View style={styles.labelRow}>
            <Text style={styles.label} numberOfLines={2}>
              {card.label}
            </Text>
            {card.required ? <Text style={styles.required}>Required</Text> : null}
          </View>
          <Text style={styles.title} numberOfLines={2}>
            {card.title}
          </Text>
          <Text style={styles.why} numberOfLines={2}>
            {card.why}
          </Text>
        </View>
      </View>
      {open ? (
        <View style={styles.plan}>
          {card.steps.length > 0 ? (
            <View style={styles.block}>
              <Text style={styles.small}>What to do</Text>
              {card.steps.map((step) => (
                <View key={step} style={styles.step}>
                  <Icon name="check" size={14} color={Maple.blue} />
                  <Text style={styles.text}>{step}</Text>
                </View>
              ))}
              {card.minutes ? (
                <View style={styles.step}>
                  <Icon name="clock" size={14} color={Maple.secondary} />
                  <Text style={styles.meta}>{`About ${card.minutes} min`}</Text>
                </View>
              ) : null}
            </View>
          ) : null}
          {card.check ? (
            <View style={styles.block}>
              <Text style={styles.small}>How you will know you have improved</Text>
              <View style={styles.step}>
                <Icon name="target" size={14} color={Maple.success} />
                <Text style={styles.text}>{card.check}</Text>
              </View>
            </View>
          ) : null}
        </View>
      ) : null}
      <View style={styles.foot}>
        {canStart ? (
          <Pressable style={styles.start} onPress={start} accessibilityRole="button" accessibilityLabel={`Start ${name}`}>
            <Text style={styles.startText}>Start</Text>
            <Icon name="arrowRight" size={14} color={Maple.white} />
          </Pressable>
        ) : null}
        {plan ? (
          <Pressable
            style={styles.toggle}
            onPress={() => setOpen((o) => !o)}
            accessibilityRole="button"
            accessibilityLabel={`What to do for ${name}`}
            accessibilityState={{ expanded: open }}>
            <Text style={styles.toggleText}>What to do</Text>
            <Icon name={open ? 'chevronUp' : 'chevronDown'} size={14} color={Maple.navy} />
          </Pressable>
        ) : null}
        {book && onSave ? (
          <Pressable
            style={styles.save}
            onPress={() => onSave(book)}
            accessibilityRole="button"
            accessibilityLabel={book.saved ? `Remove ${book.title} from My Books` : `Save ${book.title} for later`}>
            <Icon name={book.saved ? 'bookmarkOn' : 'bookmark'} size={15} color={Maple.navy} />
            {width < COMPACT_WIDTH ? null : <Text style={styles.saveText}>{book.saved ? 'Saved' : 'Save for later'}</Text>}
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

interface RecommendationsProps {
  cards: readonly StudyCard[];
  /** The width the section has. */
  width: number;
  wide: boolean;
  byId: (id: string) => ShelfBook | undefined;
  onOpenBook: (id: string) => void;
  onOpened?: (id: string) => void;
  onSave?: (b: ShelfBook) => void;
}

export function Recommendations({ cards, width, wide, byId, onOpenBook, onOpened, onSave }: RecommendationsProps) {
  if (cards.length === 0) return null;
  const cols = rowColumns(width, cards.length, { minWidth: CARD_MIN, max: MAX_COLUMNS, gap: GRID_GAP });
  const grid = wide;
  const cardWidth = grid ? Math.floor((width - GRID_GAP * (cols - 1)) / cols) : Math.min(width - Space.lg, CARD_MIN + Space.lg);
  const drawn = cards.map((c) => (
    <StudyCardView key={c.id} card={c} width={cardWidth} book={c.bookId ? byId(c.bookId) : undefined} onOpenBook={onOpenBook} onOpened={onOpened} onSave={onSave} />
  ));
  return (
    <View style={styles.section}>
      <SectionHead title="Recommended for you">
        <Text style={styles.note}>From your teachers and your marked work</Text>
      </SectionHead>
      {grid ? (
        <View style={styles.grid}>{drawn}</View>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
          {drawn}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 14 },
  note: { ...TypeScale.meta, color: Maple.secondary },
  // Each card keeps its own height, so opening one card's plan does not stretch the card beside it.
  grid: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: GRID_GAP },
  row: { gap: GRID_GAP },
  card: { gap: Space.sm, padding: Space.md, borderRadius: Radii.panel, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  top: { flexDirection: 'row', gap: Space.sm },
  tile: { width: COVER_W, height: COVER_H, alignItems: 'center', justifyContent: 'center', borderRadius: Radii.control, backgroundColor: Maple.blueSoft },
  body: { flex: 1, minWidth: 0, gap: 2 },
  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Space.sm },
  label: { ...TypeScale.meta, flexShrink: 1, fontWeight: '600', color: Maple.blue },
  why: { ...TypeScale.bodySecondary, marginTop: 2, color: Maple.body },
  plan: { gap: Space.sm, paddingTop: Space.sm, borderTopWidth: 1, borderTopColor: Maple.border },
  toggle: { height: ControlHeight.standard, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: Space.sm },
  toggleText: { ...TypeScale.label, fontWeight: '600', color: Maple.navy },
  required: { ...TypeScale.meta, flexShrink: 0, paddingHorizontal: 8, paddingVertical: 2, borderRadius: Radii.control, overflow: 'hidden', fontWeight: '600', color: Maple.navy, backgroundColor: Maple.warningSoft },
  title: { ...TypeScale.cardTitle, color: Maple.navy },
  block: { gap: 6 },
  small: { ...TypeScale.label, fontWeight: '600', color: Maple.navy },
  step: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  text: { ...TypeScale.bodySecondary, flex: 1, color: Maple.body },
  meta: { ...TypeScale.meta, color: Maple.secondary },
  foot: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Space.sm, marginTop: 'auto' },
  start: { height: ControlHeight.standard, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: Space.md, borderRadius: Radii.control, backgroundColor: Maple.navy },
  startText: { ...TypeScale.button, color: Maple.white },
  save: { height: ControlHeight.standard, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: Space.sm },
  saveText: { ...TypeScale.label, fontWeight: '600', color: Maple.navy },
});
