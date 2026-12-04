/**
 * Reading a book Maple holds inside the reader: it opens where the learner left off, turns and zooms its
 * pages, shows its own contents, and records the visit and the furthest page read as the learner goes.
 * Items Maple holds no book for get null and keep the reader's open button.
 */
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui';
import { Maple } from '@/constants/maple';
import { Type } from '@/constants/theme';
import { useRecordProgress } from '@/lib/library/queries';

import type { LiveBook } from './live-book';
import { clampPage, type ContentsEntry, readingProgress, startPage, ZOOM, zoomBy } from './pdf-book';
import type { PdfLoaded } from './pdf-pages-props';
import { PDF_IN_APP, PdfPages } from './PdfPages';

/** A page turn is recorded once the learner has stayed on the page this long. */
const RECORD_AFTER_MS = 1200;

export interface LiveReading {
  page: number;
  /** The book's pages, or 0 while it loads. */
  pages: number;
  contents: readonly ContentsEntry[];
  turnTo: (page: number) => void;
  zoom: (direction: 1 | -1) => void;
  /** The zoom, 1 for the page at the reader's width. */
  scale: number;
  /** The page itself, or the loading or error state in its place. */
  view: ReactNode;
}

export function useLiveReading(b: LiveBook): LiveReading | null {
  const record = useRecordProgress();
  const { mutate } = record;
  // The first signed link: refetching the item for fresh progress mustn't reload the book.
  const [url, setUrl] = useState(b.file);
  const [attempt, setAttempt] = useState(0);
  const [book, setBook] = useState<PdfLoaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState<number>(ZOOM.start);
  const visited = useRef(false);
  const resumeAt = useRef(b.lastPosition);

  // The book opens where the learner left off once; loading it again (a retry) keeps the page they are on.
  const opened = useRef(false);
  const onLoad = useCallback((loaded: PdfLoaded) => {
    setBook(loaded);
    // Decided here, not in the updater: React runs updaters later, when opened is already true.
    if (opened.current) setPage((p) => clampPage(p, loaded.pages));
    else setPage(startPage(resumeAt.current, loaded.pages));
    opened.current = true;
  }, []);

  useEffect(() => {
    if (!book) return;
    const t = setTimeout(() => {
      mutate({ item: b.id, ...readingProgress(page, book.pages), new_visit: !visited.current });
      visited.current = true;
    }, RECORD_AFTER_MS);
    return () => clearTimeout(t);
  }, [book, page, b.id, mutate]);

  if (!PDF_IN_APP || !url) return null;

  const retry = () => {
    setError(null);
    setBook(null);
    setUrl(b.file ?? url);
    setAttempt((n) => n + 1);
  };
  const view = (
    <View style={styles.wrap}>
      {error ? (
        <View style={styles.state}>
          <Text style={[Type.body, styles.message]}>{error}</Text>
          <Button label="Try again" variant="secondary" onPress={retry} />
        </View>
      ) : (
        <>
          {book ? null : (
            <View style={styles.state} accessibilityLiveRegion="polite">
              <ActivityIndicator color={Maple.blue} />
              <Text style={[Type.body, styles.message]}>Opening the book…</Text>
            </View>
          )}
          <PdfPages key={attempt} url={url} page={page} zoom={zoom} onLoad={onLoad} onError={setError} />
        </>
      )}
    </View>
  );
  return {
    page,
    pages: book?.pages ?? 0,
    contents: book?.contents ?? [],
    turnTo: (p) => setPage(clampPage(p, book?.pages ?? 1)),
    zoom: (d) => setZoom((z) => zoomBy(z, d)),
    scale: zoom,
    view,
  };
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  state: { alignItems: 'center', gap: 10, paddingVertical: 24 },
  message: { color: Maple.navy, textAlign: 'center' },
});
