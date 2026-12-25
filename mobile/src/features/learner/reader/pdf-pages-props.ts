import type { ContentsEntry } from './pdf-book';
import type { PageRect, ReadingSpot, SearchHit } from './reader-view';

export type HighlightColor = 'yellow' | 'green' | 'blue';
export const HIGHLIGHT_COLORS: readonly HighlightColor[] = ['yellow', 'green', 'blue'];

/** How the pages look: plain paper, warm paper, or night (the page inverted). */
export type Appearance = 'light' | 'sepia' | 'dark';

/** What the reader knows of a book once its file has loaded. */
export interface PdfLoaded {
  pages: number;
  contents: ContentsEntry[];
  /** The first page's height over its width, so a page can be given its room before it is drawn. */
  aspect: number;
  /** Whether this browser can read aloud (the Web Speech API). */
  speech?: boolean;
}

/** A highlight to draw on its page. */
export interface PageHighlight {
  id: string;
  page: number;
  color: HighlightColor;
  rects: readonly (readonly number[])[];
}

/** A request to scroll to a place in the book; seq tells one request from the last. */
export interface GoTo extends ReadingSpot {
  seq: number;
}

/** What the learner asked for from the words they selected on a page. */
export type ReaderAction =
  | { kind: 'highlight'; page: number; quote: string; rects: PageRect[]; color: HighlightColor }
  | { kind: 'note'; page: number; quote: string }
  | { kind: 'define'; word: string };

/** A book Maple holds, drawn as one column of pages that scrolls, with its text selectable. */
export interface PdfPagesProps {
  /** The signed link to the file, fetched once. */
  url: string;
  /** 1 fits a page to the reading column; more makes the pages (and their words) bigger. */
  zoom: number;
  appearance: Appearance;
  goTo: GoTo | null;
  highlights: readonly PageHighlight[];
  /** A document to look at, not a book to study: selecting words offers nothing. */
  plain?: boolean;
  /** Words to find in the book; under two letters finds nothing. */
  search: string;
  /** Reading aloud from the reading line on, until it is turned off or the book ends. */
  readAloud: boolean;
  onLoad: (book: PdfLoaded) => void;
  onError: (message: string) => void;
  /** Where the reading line is, as the learner scrolls. */
  onPosition: (spot: ReadingSpot) => void;
  onSearch: (hits: SearchHit[]) => void;
  onAction: (action: ReaderAction) => void;
  /** Reading aloud stopped by itself (the book ended, or speech failed). */
  onReadAloudEnd: () => void;
}
