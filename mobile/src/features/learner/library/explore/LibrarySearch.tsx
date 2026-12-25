/**
 * The library's search: Maple's one search input (components/ui SearchField), first on the Explore books toolbar,
 * taking the row's spare width. Typing narrows the books as the learner types; the clear button empties it.
 */
import { Pressable, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { SearchField } from '@/components/ui';
import { Maple } from '@/constants/maple';

/** The search a learner can type, as the address carries it. */
export const MAX_QUERY = 80;

interface LibrarySearchProps {
  query: string;
  onQuery: (q: string) => void;
  /** Takes the spare width of a row (the phone's toolbar); in the left column it keeps its own height. */
  fill?: boolean;
}

export function LibrarySearch({ query, onQuery, fill = true }: LibrarySearchProps) {
  const clear = query ? (
    <Pressable onPress={() => onQuery('')} accessibilityRole="button" accessibilityLabel="Clear the search" hitSlop={8} style={styles.clear}>
      <Icon name="close" size={15} color={Maple.secondary} />
    </Pressable>
  ) : null;
  return (
    <View style={fill ? styles.box : undefined}>
      <SearchField label="Search the library" placeholder="Search books, topics or authors" value={query} onChangeText={(t) => onQuery(t.slice(0, MAX_QUERY))} trailing={clear} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexGrow: 1, flexBasis: 260 },
  clear: { padding: 4 },
});
