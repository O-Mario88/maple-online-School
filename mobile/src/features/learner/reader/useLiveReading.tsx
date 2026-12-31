/**
 * Reading a book Maple holds inside the reader, as one column of pages that scrolls. It opens where the
 * learner left off (the page Maple recorded, from any device, at the line this device last showed), keeps
 * that place as they read and records the visit and the page with Maple, so another device opens there
 * too. It holds the reader's tools: zoom, appearance, search, reading aloud, and the learner's highlights;
 * words selected on a page become a highlight, a note to write or a word to look up.
 * Items Maple holds no book for get null and keep the reader's open button.
 */
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui';
import { Maple } from '@/constants/maple';
import { Type } from '@/constants/theme';
import { type LibraryHighlight, useHighlightActions, useHighlights } from '@/lib/library/notes';
import { useRecordProgress } from '@/lib/library/queries';
import { toast } from '@/lib/toast';

import type { LiveBook } from './live-book';
import { clampPage, type ContentsEntry, readingProgress, startPage, ZOOM, zoomBy } from './pdf-book';
import type { Appearance, GoTo, PdfLoaded, ReaderAction } from './pdf-pages-props';
import { PDF_IN_APP, PdfPages } from './PdfPages';
import { MIN_SEARCH, type ReadingSpot, type SearchHit } from './reader-view';
import { keepPageColour, keptPageColour } from './page-colour';
import { savedSpot, saveSpot } from './reading-spot';

/** The page is recorded with Maple once the learner has stayed on it this long. */
const RECORD_AFTER_MS = 1200;
/** While a page stays open Maple hears so this often: it counts the reading from the time between two reports. */
const STILL_READING_MS = 20_000;

/** Something the selected words asked of the reader around the page: a note to write, or a word to define. */
export type ReaderRequest = ({ kind: 'note'; page: number; quote: string } | { kind: 'define'; word: string }) & { seq: number };

export interface LiveReading {
  /** The page under the reading line. */
  page: number;
  /** The book's pages, or 0 while it loads. */
  pages: number;
  contents: readonly ContentsEntry[];
  /** Scrolls to the top of a page (or a place on it). */
  turnTo: (page: number, offset?: number) => void;
  zoom: (direction: 1 | -1) => void;
  /** The zoom, 1 for a page fitted to the reading column. */
  scale: number;
  appearance: Appearance;
  setAppearance: (a: Appearance) => void;
  search: string;
  setSearch: (q: string) => void;
  /** The pages with the words searched for, or null while the search runs. */
  hits: SearchHit[] | null;
  /** Whether this device can read aloud. */
  speech: boolean;
  readAloud: boolean;
  setReadAloud: (on: boolean) => void;
  highlights: readonly LibraryHighlight[];
  removeHighlight: (id: string) => void;
  request: ReaderRequest | null;
  /** The pages themselves, or the loading or error state in their place. */
  view: ReactNode;
}

const NONE: readonly LibraryHighlight[] = [];

/** openAt: a page a teacher's study task names; the book opens there instead of where the learner left off. */
export function useLiveReading(b: LiveBook, openAt?: number): LiveReading | null {
  const { mutate } = useRecordProgress();
  const marks = useHighlights(b.id);
  const { add: addMark, remove: removeMark } = useHighlightActions(b.id);
  // The first signed link: refetching the item for fresh progress mustn't reload the book.
  const [url, setUrl] = useState(b.file);
  const [attempt, setAttempt] = useState(0);
  const [book, setBook] = useState<PdfLoaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [spot, setSpot] = useState<ReadingSpot | null>(null);
  const [goTo, setGoTo] = useState<GoTo | null>(null);
  const [zoom, setZoom] = useState<number>(ZOOM.start);
  const [appearance, setShown] = useState<Appearance>('light');
  const setAppearance = useCallback((colour: Appearance) => {
    setShown(colour);
    void keepPageColour(colour);
  }, []);
  useEffect(() => {
    void keptPageColour().then((colour) => colour && setShown(colour));
  }, []);
  const [search, setSearch] = useState('');
  const [found, setFound] = useState<{ query: string; hits: SearchHit[] }>({ query: '', hits: [] });
  const [readAloud, setReadAloud] = useState(false);
  const [request, setRequest] = useState<ReaderRequest | null>(null);
  const seq = useRef(0);
  const visited = useRef(false);
  const resumeAt = useRef(b.lastPosition);
  const here = useRef<ReadingSpot | null>(null);
  const query = useRef('');
  // Places the page view reports before the reader has sent it where the learner left off are its own
  // starting point (the top of the book), not the learner's.
  const placed = useRef(false);

  const jump = useCallback((page: number, offset = 0) => {
    seq.current += 1;
    placed.current = true;
    setGoTo({ page, offset, seq: seq.current });
  }, []);

  const onLoad = useCallback(
    async (loaded: PdfLoaded) => {
      setBook(loaded);
      if (here.current) {
        jump(clampPage(here.current.page, loaded.pages), here.current.offset);
        return;
      }
      if (openAt && openAt > 0) {
        jump(clampPage(openAt, loaded.pages), 0);
        return;
      }
      const page = startPage(resumeAt.current, loaded.pages);
      const kept = await savedSpot(b.id);
      jump(page, kept && kept.page === page ? kept.offset : 0);
    },
    [b.id, jump, openAt],
  );

  const onPosition = useCallback(
    (now: ReadingSpot) => {
      if (!placed.current) return;
      here.current = now;
      setSpot(now);
      void saveSpot(b.id, now);
    },
    [b.id],
  );

  const onAction = useCallback(
    (a: ReaderAction) => {
      if (a.kind === 'highlight') {
        addMark.mutate({ page: a.page, quote: a.quote, rects: a.rects, color: a.color }, { onError: (e) => toast(e.message) });
        return;
      }
      seq.current += 1;
      setRequest(a.kind === 'note' ? { kind: 'note', page: a.page, quote: a.quote, seq: seq.current } : { kind: 'define', word: a.word, seq: seq.current });
    },
    [addMark],
  );

  // The page view answers for the search it was last given.
  const onSearch = useCallback((hits: SearchHit[]) => setFound({ query: query.current, hits }), []);
  const searchFor = useCallback((q: string) => {
    query.current = q;
    setSearch(q);
  }, []);
  const stopReading = useCallback(() => setReadAloud(false), []);

  const page = spot?.page ?? 0;
  useEffect(() => {
    if (!book || page < 1 || !b.keepsProgress) return undefined;
    const t = setTimeout(() => {
      mutate({ item: b.id, ...readingProgress(page, book.pages), new_visit: !visited.current });
      visited.current = true;
    }, RECORD_AFTER_MS);
    return () => clearTimeout(t);
  }, [book, page, b.id, b.keepsProgress, mutate]);

  // The page still open: said now and then while the app is in front, and as the learner puts it away.
  const pages = book?.pages ?? 0;
  useEffect(() => {
    if (pages < 1 || !b.keepsProgress) return undefined;
    const say = () => {
      if (here.current && visited.current) mutate({ item: b.id, ...readingProgress(here.current.page, pages), staying: true });
    };
    const t = setInterval(() => {
      if (AppState.currentState === 'active') say();
    }, STILL_READING_MS);
    const leaving = AppState.addEventListener('change', (state) => {
      if (state !== 'active') say();
    });
    return () => {
      clearInterval(t);
      leaving.remove();
      say();
    };
  }, [pages, b.id, b.keepsProgress, mutate]);

  if (!PDF_IN_APP || !url) return null;

  const retry = () => {
    setError(null);
    setBook(null);
    setUrl(b.file ?? url);
    setAttempt((n) => n + 1);
  };
  const highlights = marks.data ?? NONE;
  const view = (
    <View style={styles.fill}>
      {error ? (
        <View style={styles.state}>
          <Text style={[Type.body, styles.message]}>{error}</Text>
          <Button label="Try again" variant="secondary" onPress={retry} />
        </View>
      ) : (
        <PdfPages
          key={attempt}
          url={url}
          zoom={zoom}
          appearance={appearance}
          goTo={goTo}
          highlights={highlights}
          search={search}
          readAloud={readAloud}
          onLoad={(loaded) => void onLoad(loaded)}
          onError={setError}
          onPosition={onPosition}
          onSearch={onSearch}
          onAction={onAction}
          onReadAloudEnd={stopReading}
        />
      )}
      {book || error ? null : (
        <View style={[styles.state, styles.over]} accessibilityLiveRegion="polite">
          <ActivityIndicator color={Maple.blue} />
          <Text style={[Type.body, styles.message]}>Opening the book…</Text>
        </View>
      )}
    </View>
  );
  const searching = search.trim().length >= MIN_SEARCH && found.query !== search;
  return {
    page: Math.max(page, 1),
    pages: book?.pages ?? 0,
    contents: book?.contents ?? [],
    turnTo: (p, offset = 0) => jump(clampPage(p, book?.pages ?? 1), offset),
    zoom: (d) => setZoom((z) => zoomBy(z, d)),
    scale: zoom,
    appearance,
    setAppearance,
    search,
    setSearch: searchFor,
    hits: searching ? null : found.hits,
    speech: book?.speech === true,
    readAloud,
    setReadAloud,
    highlights,
    removeHighlight: (id) => removeMark.mutate(id, { onError: (e) => toast(e.message) }),
    request,
    view,
  };
}

const styles = StyleSheet.create({
  fill: { flex: 1, minHeight: 0 },
  state: { alignItems: 'center', gap: 10, paddingVertical: 24 },
  over: { position: 'absolute', top: 0, left: 0, right: 0 },
  message: { color: Maple.navy, textAlign: 'center' },
});
