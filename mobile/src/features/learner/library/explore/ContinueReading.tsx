/**
 * Continue reading, the page's first section: up to three things the learner started, each with its cover, where
 * they left it (the page, or a video's time) and how far through they are. Side by side on wide screens; a row to
 * swipe on phones.
 */
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Maple, Radii, TypeScale } from '@/constants/maple';
import { cardTitle, progressLine } from '@/lib/library/explore';
import type { LibraryHub, ShelfBook } from '@/lib/library/hub';

import { BookCover } from '../cover/BookCover';

const GAP = 16;
const PHONE_CARD = 292;
const THUMB = { width: 52, height: 72 } as const;

export function SectionHead({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <View style={styles.head}>
      <Text style={styles.headTitle} role="heading" aria-level={2}>
        {title}
      </Text>
      {children ? <View style={styles.headSide}>{children}</View> : null}
    </View>
  );
}

type Started = LibraryHub['continue'][number];

function ContinueCard({ b, c, width, onOpen }: { b: ShelfBook; c: Started; width: number; onOpen: (b: ShelfBook) => void }) {
  const line = progressLine(c.progress, c.position ?? 0, b.type);
  return (
    <Pressable
      onPress={() => onOpen(b)}
      style={({ hovered }: { hovered?: boolean }) => [styles.card, { width }, hovered && styles.cardHover]}
      // Read by the words it shows, the title and how far they are, under the section's Continue reading heading.
      accessibilityRole="link">
      <BookCover b={b} width={THUMB.width} height={THUMB.height} style={styles.thumb} />
      <View style={styles.cardText}>
        <Text style={styles.cardTitle} numberOfLines={1}>
          {cardTitle(b)}
        </Text>
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${Math.round(c.progress * 100)}%` }]} />
        </View>
        <Text style={styles.cardLine} numberOfLines={1}>
          {line}
        </Text>
      </View>
      <Icon name="arrowRight" size={18} color={Maple.navy} />
    </Pressable>
  );
}

interface ContinueReadingProps {
  started: readonly Started[];
  byId: (id: string) => ShelfBook | undefined;
  width: number;
  wide: boolean;
  onOpen: (b: ShelfBook) => void;
  /** The reading tools menu, which sits at the right of this section's heading. */
  tools?: ReactNode;
}

export function ContinueReading({ started, byId, width, wide, onOpen, tools }: ContinueReadingProps) {
  const items = started.flatMap((c) => {
    const b = byId(c.id);
    return b ? [{ b, c }] : [];
  });
  const cardWidth = wide ? Math.floor((width - GAP * 2) / 3) : PHONE_CARD;
  const cards = items.map(({ b, c }) => <ContinueCard key={c.id} b={b} c={c} width={wide ? cardWidth : Math.min(PHONE_CARD, width - 24)} onOpen={onOpen} />);
  return (
    <View style={styles.section}>
      <SectionHead title="Continue reading">
        {items.length > 0 && wide ? <Text style={styles.note}>Your place is kept on every device</Text> : null}
        {tools}
      </SectionHead>
      {items.length === 0 ? (
        <View style={styles.empty}>
          <Icon name="book" size={18} color={Maple.secondary} />
          <Text style={styles.emptyText}>Nothing in progress yet. Open a book to start, and it will wait for you here.</Text>
        </View>
      ) : wide ? (
        <View style={styles.row}>{cards}</View>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
          {cards}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 14 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' },
  headTitle: { ...TypeScale.sectionTitle, fontSize: 22, color: Maple.navy },
  headSide: { flexDirection: 'row', alignItems: 'center', gap: 16, marginLeft: 'auto' },
  note: { ...TypeScale.meta, color: Maple.secondary },
  row: { flexDirection: 'row', gap: GAP },
  card: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: Radii.panel, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  cardHover: { borderColor: Maple.blueLine },
  thumb: { borderRadius: 6 },
  cardText: { flex: 1, minWidth: 0, gap: 8 },
  cardTitle: { ...TypeScale.cardTitle, color: Maple.navy },
  track: { height: 4, borderRadius: 2, backgroundColor: Maple.blueSelected, overflow: 'hidden' },
  fill: { height: 4, borderRadius: 2, backgroundColor: Maple.blue },
  cardLine: { ...TypeScale.meta, color: Maple.secondary },
  empty: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 16, borderRadius: Radii.panel, borderWidth: 1, borderStyle: 'dashed', borderColor: Maple.borderStrong, backgroundColor: Maple.surface },
  emptyText: { ...TypeScale.bodySecondary, flex: 1, color: Maple.secondary },
});
