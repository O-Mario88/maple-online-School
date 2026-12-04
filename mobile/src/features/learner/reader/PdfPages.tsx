/**
 * A book Maple holds, drawn page by page inside the reader in the phone apps: the page is drawn by pdf.js
 * in a small web view (PdfDom.tsx), as on the web, so no separate PDF viewer is needed. The view takes the
 * page's own shape, at the reader's width and zoom.
 */
import { useState } from 'react';
import { type LayoutChangeEvent, Platform, StyleSheet, View } from 'react-native';

import { Maple } from '@/constants/maple';
import { Radius } from '@/constants/theme';

import PdfDom from './PdfDom';
import type { PdfLoaded, PdfPagesProps } from './pdf-pages-props';

/** Whether this build draws a book's pages inside Maple's reader. */
export const PDF_IN_APP = true;

/** A page's height over its width until the book says otherwise (A4). */
const A4 = Math.SQRT2;

/** The page's width; a hidden reader (width 0) keeps the last one, so the book isn't closed and opened again. */
function keepWidth(set: (w: number) => void, e: LayoutChangeEvent) {
  const w = Math.floor(e.nativeEvent.layout.width);
  if (w > 0) set(w);
}

export function PdfPages({ url, page, zoom, onLoad, onError }: PdfPagesProps) {
  const [width, setWidth] = useState(0);
  const [aspect, setAspect] = useState(A4);
  const loaded = async (book: PdfLoaded) => {
    if (book.aspect > 0) setAspect(book.aspect);
    onLoad(book);
  };
  const failed = async (message: string) => onError(message);
  const height = Math.ceil(width * aspect * zoom);
  return (
    <View style={styles.frame} onLayout={(e: LayoutChangeEvent) => keepWidth(setWidth, e)}>
      {width > 0 ? (
        <PdfDom url={url} page={page} zoom={zoom} onLoad={loaded} onError={failed} dom={{ ...WEB_VIEW, style: { width, height } }} />
      ) : null}
    </View>
  );
}

/**
 * On iOS, react-native-webview rather than Expo's own DOM web view: Expo's sends the first props before
 * its native view is ready, and that rejection is never caught. Android keeps Expo's, since there
 * react-native-webview never hands the page the host OS the DOM runtime needs, and the book never opens.
 */
const WEB_VIEW = { useExpoDOMWebView: Platform.OS !== 'ios', bounces: false, showsVerticalScrollIndicator: false } as const;

const styles = StyleSheet.create({
  frame: { width: '100%', borderRadius: Radius.control, borderWidth: 1, borderColor: Maple.blueSelected, backgroundColor: Maple.surface, overflow: 'hidden' },
});
