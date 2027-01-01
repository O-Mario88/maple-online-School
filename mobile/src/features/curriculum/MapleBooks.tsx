import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { TypeScale } from '@/constants/maple';
import { FORM, FormLabel, OutlineButton } from '@/features/shared/DesignForm';
import { mapleBooks, type MapleChapter } from '@/lib/curriculum/schemes';

interface MapleBooksProps {
  books: { chapter: MapleChapter | null; guide: MapleChapter | null } | undefined;
  /** Called before the reader opens, for a sheet to close first. */
  onOpen?: () => void;
}

/**
 * The topic's approved chapters of Maple's learner's book and teacher's guide (docs/curriculum-ncdc.md N6d), beside a
 * scheme week's lessons and in a lesson plan, each opening in the library's reader. Nothing shows when it has none.
 */
export function MapleBooks({ books, onOpen }: MapleBooksProps) {
  const rows = mapleBooks(books);
  if (rows.length === 0) return null;
  const open = (id: string) => {
    onOpen?.();
    router.push({ pathname: '/learn/library/[id]', params: { id } });
  };
  return (
    <View style={styles.books}>
      <FormLabel>Maple’s books</FormLabel>
      {rows.map((r) => (
        <View key={r.id} style={styles.row}>
          <View style={styles.text}>
            <Text style={styles.title}>{r.title}</Text>
            <Text style={styles.kind}>{r.kind}</Text>
          </View>
          <OutlineButton label="Open" accessibilityLabel={`Open ${r.title}`} onPress={() => open(r.id)} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  books: { gap: 4, paddingTop: 8, borderTopWidth: 1, borderTopColor: FORM.line },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, paddingVertical: 4 },
  text: { flexGrow: 1, flexShrink: 1, flexBasis: 200, minWidth: 200, gap: 2 },
  title: { ...TypeScale.button, color: FORM.ink },
  kind: { ...TypeScale.meta, color: FORM.body },
});
