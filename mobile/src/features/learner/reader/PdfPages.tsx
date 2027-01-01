/**
 * A book Maple holds, in the phone apps' reader: the pages are drawn by pdf.js in a small web view
 * (PdfDom.tsx), as on the web, so no separate PDF viewer is needed. The view fills the room the reader
 * gives it and scrolls the book itself.
 */
import { Platform, StyleSheet, View } from 'react-native';

import { wrapText } from '@/lib/dom-text';

import PdfDom from './PdfDom';
import type { PdfPagesProps } from './pdf-pages-props';

/** Whether this build draws a book's pages inside Maple's reader. */
export const PDF_IN_APP = true;

export function PdfPages({ onLoad, onError, onPosition, onSearch, onAction, onReadAloudEnd, ...rest }: PdfPagesProps) {
  return (
    <View style={styles.fill}>
      <PdfDom
        {...rest}
        search={wrapText(rest.search)}
        onLoad={async (b) => onLoad(b)}
        onError={async (m) => onError(m)}
        onPosition={async (s) => onPosition(s)}
        onSearch={async (h) => onSearch(h)}
        onAction={async (a) => onAction(a)}
        onReadAloudEnd={async () => onReadAloudEnd()}
        dom={WEB_VIEW}
      />
    </View>
  );
}

/**
 * On iOS, react-native-webview rather than Expo's own DOM web view: Expo's sends the first props before
 * its native view is ready, and that rejection is never caught. Android keeps Expo's, since there
 * react-native-webview never hands the page the host OS the DOM runtime needs, and the book never opens.
 */
const WEB_VIEW = { useExpoDOMWebView: Platform.OS !== 'ios', bounces: false, style: { flex: 1 } } as const;

const styles = StyleSheet.create({
  fill: { flex: 1, minHeight: 0 },
});
