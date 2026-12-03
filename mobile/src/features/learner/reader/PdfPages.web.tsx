/**
 * A book Maple holds, drawn page by page inside the reader on the web with pdf.js. The file is fetched once
 * by its signed link and kept in memory only; pdf.js runs on the page (its worker code loaded alongside), so
 * no separate worker file has to be served. Scripts inside a PDF never run.
 */
import { type CSSProperties, useEffect, useRef, useState } from 'react';
import { type LayoutChangeEvent, ScrollView, StyleSheet, View } from 'react-native';

import { Maple } from '@/constants/maple';
import { Radius } from '@/constants/theme';

import { contentsFrom, type OutlineNode } from './pdf-book';
import type { PdfPagesProps } from './pdf-pages-props';

/** Whether this build draws a book's pages inside Maple's reader. */
export const PDF_IN_APP = true;

type PdfJs = typeof import('pdfjs-dist');
type PdfDocument = Awaited<ReturnType<PdfJs['getDocument']>['promise']>;

let pdfjs: Promise<PdfJs> | null = null;

/** pdf.js, loaded the first time a book opens, with its worker code on this page. */
function loadPdfJs(): Promise<PdfJs> {
  pdfjs ??= Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.mjs')]).then(([lib, worker]) => {
    (globalThis as { pdfjsWorker?: unknown }).pdfjsWorker = worker;
    return lib;
  });
  return pdfjs;
}

async function openBook(url: string): Promise<PdfDocument> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(res.status === 403 ? 'This book’s link has expired. Open it again from the library.' : 'We couldn’t open this book.');
  const data = new Uint8Array(await res.arrayBuffer());
  const lib = await loadPdfJs();
  return lib.getDocument({ data, enableXfa: false }).promise;
}

/** The page an outline entry leads to (1-based), or null. */
async function pageOf(doc: PdfDocument, dest: OutlineNode['dest']): Promise<number | null> {
  const target = typeof dest === 'string' ? await doc.getDestination(dest) : dest;
  const ref = target?.[0];
  if (ref == null) return null;
  if (typeof ref === 'number') return ref + 1;
  return (await doc.getPageIndex(ref as Parameters<PdfDocument['getPageIndex']>[0])) + 1;
}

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
        if (!live) return;
        const outline = ((await d.getOutline().catch(() => null)) ?? []) as OutlineNode[];
        const contents = await contentsFrom(outline, (dest) => pageOf(d, dest));
        if (!live) return;
        setDoc(d);
        reported.current.onLoad({ pages: d.numPages, contents });
      })
      .catch((e: unknown) => {
        if (live) reported.current.onError(e instanceof Error && e.message.startsWith('This book') ? e.message : 'We couldn’t open this book.');
      });
    return () => {
      live = false;
      void opened?.loadingTask.destroy();
    };
  }, [url]);

  useEffect(() => {
    const target = canvas.current;
    if (!doc || !target || width <= 0) return;
    let live = true;
    let task: { cancel: () => void; promise: Promise<void> } | null = null;
    void doc.getPage(page).then((p) => {
      if (!live) return;
      const fit = (width / p.getViewport({ scale: 1 }).width) * zoom;
      const dpr = window.devicePixelRatio || 1;
      const viewport = p.getViewport({ scale: fit * dpr });
      target.width = Math.floor(viewport.width);
      target.height = Math.floor(viewport.height);
      target.style.width = `${Math.floor(viewport.width / dpr)}px`;
      target.style.height = `${Math.floor(viewport.height / dpr)}px`;
      task = p.render({ canvas: target, viewport });
      task.promise.catch(() => undefined);
    });
    return () => {
      live = false;
      task?.cancel();
    };
  }, [doc, page, zoom, width]);

  const onLayout = (e: LayoutChangeEvent) => setWidth(Math.floor(e.nativeEvent.layout.width));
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
