/** The page buttons under a long list: Previous, the numbers, Next. The Library's own, shared with the video pages. */
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Maple, TypeScale } from '@/constants/maple';
import { pageNumbers } from '@/lib/library/explore';

interface PageNumbersProps {
  page: number;
  pages: number;
  onPage: (page: number) => void;
  /** What the pages are of, for a screen reader: "Pages of books". */
  label: string;
}

export function PageNumbers({ page, pages, onPage, label }: PageNumbersProps) {
  if (pages <= 1) return null;
  return (
    <View style={styles.pages} role="navigation" accessibilityLabel={label}>
      {page > 1 ? (
        <Pressable onPress={() => onPage(page - 1)} style={styles.pageWide} accessibilityRole="button" accessibilityLabel="Previous page">
          <Icon name="chevronLeft" size={14} color={Maple.navy} />
          <Text style={styles.pageText}>Previous</Text>
        </Pressable>
      ) : null}
      {pageNumbers(page, pages).map((m, i) =>
        m === 'gap' ? (
          <Text key={`gap${i}`} style={styles.gap}>
            …
          </Text>
        ) : (
          <Pressable key={m} onPress={() => onPage(m)} style={[styles.page, m === page && styles.pageOn]} accessibilityRole="button" accessibilityLabel={`Page ${m}`} accessibilityState={{ selected: m === page }}>
            <Text style={[styles.pageText, m === page && styles.pageTextOn]}>{m}</Text>
          </Pressable>
        ),
      )}
      {page < pages ? (
        <Pressable onPress={() => onPage(page + 1)} style={styles.pageWide} accessibilityRole="button" accessibilityLabel="Next page">
          <Text style={styles.pageText}>Next</Text>
          <Icon name="arrowRight" size={14} color={Maple.navy} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  pages: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 6 },
  page: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 8, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  pageOn: { borderColor: Maple.navy, backgroundColor: Maple.navy },
  pageWide: { height: 40, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, borderRadius: 8, borderWidth: 1, borderColor: Maple.border, backgroundColor: Maple.surface },
  pageText: { ...TypeScale.label, fontWeight: '600', color: Maple.navy, fontVariant: ['tabular-nums'] },
  pageTextOn: { color: Maple.white },
  gap: { ...TypeScale.label, color: Maple.secondary },
});
