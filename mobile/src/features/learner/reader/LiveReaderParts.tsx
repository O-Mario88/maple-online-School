/**
 * Pieces the reader layouts share for a book Maple holds: the bookmark toggle and the learner's bookmarks.
 */
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { ErrorText, IconButton, Tap } from '@/components/ui';
import { Maple } from '@/constants/maple';
import { Radius, Type } from '@/constants/theme';
import { useBookmarks, useSetBookmark } from '@/lib/library/notes';
import { toast } from '@/lib/toast';

/** The reference is 1536 wide; the learner sidebar is 187 and the header 54. */
export const READER_REF_WIDTH = 1536;
/** The body's own side margins beside the frame's sidebar strip; trimmed so it lines up with the top bar. */
export const READER_TRIM = { left: 18, right: 12 } as const;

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
export function BookmarkList({ item, onGo }: { item: string; onGo: (page: number) => void }) {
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

const styles = StyleSheet.create({
  title: { color: Maple.navy },
  muted: { color: Maple.secondary },
  hover: { backgroundColor: Maple.blueSoft },
  toc: { gap: 2 },
  mark: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: Radius.md, borderWidth: 1, borderColor: Maple.blueSelected, backgroundColor: Maple.surface },
  markText: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: Radius.md },
});
