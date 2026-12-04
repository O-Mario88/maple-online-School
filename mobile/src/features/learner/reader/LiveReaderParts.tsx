/**
 * Pieces both reader layouts share for a book Maple holds: its numbered contents, the learner's notes and
 * bookmarks, the bookmark toggle, and how far through the book they are.
 */
import { useState } from 'react';
import { type LayoutChangeEvent, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { ErrorText, IconButton, Segmented, Tap } from '@/components/ui';
import { Maple } from '@/constants/maple';
import { Radius, Type } from '@/constants/theme';
import { useBookmarks, useSetBookmark } from '@/lib/library/notes';
import { toast } from '@/lib/toast';

import { LiveNotes } from './LiveNotes';
import type { ContentsEntry } from './pdf-book';
import { numberedContents, pageFromTrack, percentRead } from './reader-notes';

/** The reference is 1536 wide; the learner sidebar is 187 and the header 54. */
export const READER_REF_WIDTH = 1536;
/** The body's own side margins beside the frame's sidebar strip; trimmed so it lines up with the top bar. */
export const READER_TRIM = { left: 18, right: 12 } as const;

/** The book's contents, numbered, with the part being read marked; a tap turns to it. */
export function NumberedContents({ contents, page, onPick }: { contents: readonly ContentsEntry[]; page: number; onPick: (page: number) => void }) {
  if (contents.length === 0) return <Text style={[Type.small, styles.muted]}>This book has no contents list.</Text>;
  const numbered = numberedContents(contents);
  const current = numbered.reduce<(typeof numbered)[number] | null>((at, c) => (c.page <= page && (!at || c.page >= at.page) ? c : at), null);
  return (
    <View style={styles.toc}>
      {numbered.map((c) => {
        const on = c === current;
        return (
          <Tap key={`${c.number}-${c.page}`} style={[styles.tocRow, c.depth > 0 && styles.tocSection, on && styles.tocOn]} onPress={() => onPick(c.page)} label={`${c.number} ${c.title}, page ${c.page}`} selected={on} hoverStyle={styles.hover}>
            <Text style={[Type.small, styles.tocNumber, on && styles.tocTextOn]}>{c.number}</Text>
            <Text style={[Type.small, c.depth > 0 ? styles.tocText : styles.tocChapter, on && styles.tocTextOn]}>{c.title}</Text>
            <Text style={[Type.caption, styles.muted]}>{c.page}</Text>
          </Tap>
        );
      })}
    </View>
  );
}

/** Whether the page being read is bookmarked, and the toggle. */
export function usePageBookmark(item: string, page: number) {
  const bookmarks = useBookmarks(item);
  const set = useSetBookmark(item);
  const on = (bookmarks.data ?? []).some((b) => b.page === page);
  const toggle = () =>
    set.mutate(
      { page, on: !on },
      { onSuccess: () => toast(on ? `Bookmark on page ${page} removed.` : `Page ${page} bookmarked.`), onError: (e) => toast(e.message) },
    );
  return { on, toggle, busy: set.isPending };
}

/** The pages the learner bookmarked; a tap turns to one. */
function BookmarkList({ item, onGo }: { item: string; onGo: (page: number) => void }) {
  const bookmarks = useBookmarks(item);
  const set = useSetBookmark(item);
  if (bookmarks.error) return <ErrorText message={bookmarks.error.message} />;
  const list = bookmarks.data ?? [];
  if (!bookmarks.isPending && list.length === 0) {
    return <Text style={[Type.small, styles.muted]}>No bookmarks yet. Use Bookmark to keep a page you want to come back to.</Text>;
  }
  return (
    <View style={styles.toc}>
      {list.map((b) => (
        <View key={b.page} style={styles.mark}>
          <Tap style={styles.markText} onPress={() => onGo(b.page)} label={`Go to page ${b.page}`} hoverStyle={styles.hover}>
            <Icon name="bookmarkOn" size={18} color={Maple.blue} />
            <Text style={[Type.bodyStrong, styles.title]}>{`Page ${b.page}`}</Text>
          </Tap>
          <IconButton icon="trash" label={`Remove bookmark on page ${b.page}`} onPress={() => set.mutate({ page: b.page, on: false }, { onError: (e) => toast(e.message) })} />
        </View>
      ))}
    </View>
  );
}

type Pane = 'notes' | 'bookmarks';
const PANES = [
  { value: 'notes', label: 'Notes' },
  { value: 'bookmarks', label: 'Bookmarks' },
] as const;

/** The learner's notes, or their bookmarks. */
export function NotesPane({ item, page, onGo }: { item: string; page: number; onGo: (page: number) => void }) {
  const [pane, setPane] = useState<Pane>('notes');
  return (
    <View style={styles.pane}>
      <Segmented label="Notes or bookmarks" options={PANES} value={pane} onChange={setPane} />
      {pane === 'notes' ? <LiveNotes item={item} page={page} onGo={onGo} /> : <BookmarkList item={item} onGo={onGo} />}
    </View>
  );
}

/** "Page 4 of 24", a track to tap along to turn to a page, and how far through the book that is. */
export function PageTrack({ page, pages, onTurn, light = false }: { page: number; pages: number; onTurn: (page: number) => void; light?: boolean }) {
  const [width, setWidth] = useState(0);
  const percent = percentRead(page, pages);
  const ink = light ? styles.onDark : styles.title;
  return (
    <View style={styles.track}>
      <Text style={[Type.caption, ink]}>{pages ? `Page ${page} of ${pages}` : 'Opening…'}</Text>
      <View
        style={styles.rail}
        onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => pages > 0}
        onResponderRelease={(e) => onTurn(pageFromTrack(e.nativeEvent.locationX, width, pages))}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Page"
        accessibilityValue={{ min: 1, max: Math.max(pages, 1), now: page, text: `Page ${page} of ${pages}` }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => onTurn(e.nativeEvent.actionName === 'increment' ? page + 1 : page - 1)}>
        <View style={[styles.fill, { width: `${percent}%` }]} />
      </View>
      <Text style={[Type.caption, ink]}>{`${percent}%`}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  title: { color: Maple.navy },
  muted: { color: Maple.secondary },
  onDark: { color: Maple.white },
  hover: { backgroundColor: Maple.blueSoft },
  toc: { gap: 2 },
  tocRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8, paddingVertical: 8, paddingHorizontal: 10, borderRadius: Radius.sm },
  tocSection: { paddingLeft: 22 },
  tocOn: { backgroundColor: Maple.blueSelected },
  tocNumber: { minWidth: 26, fontWeight: '700', color: Maple.blueText },
  tocChapter: { flex: 1, minWidth: 0, fontWeight: '600', color: Maple.navy },
  tocText: { flex: 1, minWidth: 0, color: Maple.body },
  tocTextOn: { color: Maple.blue, fontWeight: '700' },
  pane: { gap: 12 },
  mark: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: Radius.md, borderWidth: 1, borderColor: Maple.blueSelected, backgroundColor: Maple.surface },
  markText: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: Radius.md },
  track: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  rail: { flex: 1, height: 8, borderRadius: Radius.pill, backgroundColor: Maple.blueSelected, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: Radius.pill, backgroundColor: Maple.blue },
});
