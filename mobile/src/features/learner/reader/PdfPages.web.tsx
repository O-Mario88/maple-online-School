/**
 * A book Maple holds, drawn page by page inside the reader on the web with pdf.js (pdf-canvas.ts).
 */
import { type CSSProperties, useEffect, useRef, useState } from 'react';
import { type LayoutChangeEvent, ScrollView, StyleSheet, View } from 'react-native';

import { Maple } from '@/constants/maple';
import { Radius } from '@/constants/theme';

import { describe, drawPage, openBook, openError, type PdfDocument } from './pdf-canvas';
import type { PdfPagesProps } from './pdf-pages-props';

/** Whether this build draws a book's pages inside Maple's reader. */
export const PDF_IN_APP = true;

export function PdfPages({ url, page, zoom, onLoad, onError }: PdfPagesProps) {
  const [doc, setDoc] = useState<PdfDocument | null>(null);
  const [width, setWidth] = useState(0);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const reported = useRef({ onLoad, onError });
  useEffect(() => {
    reported.current = { onLoad, onError };
  }, [onLoad, onError]);

  useEffect(() => {
    let live = true;
    let opened: PdfDocument | null = null;
    openBook(url)
      .then(async (d) => {
        opened = d;
        const loaded = await describe(d);
        if (!live) return;
        setDoc(d);
        reported.current.onLoad(loaded);
      })
      .catch((e: unknown) => {
        if (live) reported.current.onError(openError(e));
      });
    return () => {
      live = false;
      void opened?.loadingTask.destroy();
    };
  }, [url]);

  useEffect(() => {
    if (!doc || !canvas.current || width <= 0) return;
    return drawPage(doc, page, canvas.current, width, zoom);
  }, [doc, page, zoom, width]);

  // A hidden reader (width 0) keeps the last width, so the page isn't drawn again for nothing.
  const onLayout = (e: LayoutChangeEvent) => {
    const w = Math.floor(e.nativeEvent.layout.width);
    if (w > 0) setWidth(w);
  };
  return (
    <View style={styles.frame} onLayout={onLayout}>
      <ScrollView horizontal contentContainerStyle={styles.sheet}>
        <canvas ref={canvas} role="img" aria-label={`Page ${page} of the book`} style={canvasStyle} />
      </ScrollView>
    </View>
  );
}

const canvasStyle: CSSProperties = { display: 'block', backgroundColor: Maple.surface };

const styles = StyleSheet.create({
  frame: { width: '100%', borderRadius: Radius.control, borderWidth: 1, borderColor: Maple.blueSelected, backgroundColor: Maple.blueSoft, overflow: 'hidden' },
  sheet: { flexGrow: 1, justifyContent: 'center' },
});
