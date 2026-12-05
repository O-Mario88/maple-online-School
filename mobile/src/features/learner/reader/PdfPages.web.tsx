/**
 * A book Maple holds, in the web app's reader: one column of pages that scrolls (PdfScroll.tsx), filling
 * the room the reader gives it.
 */
import { StyleSheet, View } from 'react-native';

import type { PdfPagesProps } from './pdf-pages-props';
import { PdfScroll } from './PdfScroll';

/** Whether this build draws a book's pages inside Maple's reader. */
export const PDF_IN_APP = true;

export function PdfPages(props: PdfPagesProps) {
  return (
    <View style={styles.fill}>
      <PdfScroll {...props} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minHeight: 0, position: 'relative', overflow: 'hidden' },
});
