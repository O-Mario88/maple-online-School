import type { ContentsEntry } from './pdf-book';

/** What the reader knows of a book once its file has loaded. */
export interface PdfLoaded {
  pages: number;
  contents: ContentsEntry[];
  /** The first page's height over its width, so a page can be given its room before it is drawn. */
  aspect: number;
}

/** A book Maple holds, drawn one page at a time in the reader. */
export interface PdfPagesProps {
  /** The signed link to the file, fetched once. */
  url: string;
  page: number;
  zoom: number;
  onLoad: (book: PdfLoaded) => void;
  onError: (message: string) => void;
}
