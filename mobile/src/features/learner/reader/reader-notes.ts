/**
 * The small sums behind the reader's notes and its place in a book: how a note is stamped, how far
 * through the book the learner is, how the book's contents are numbered, and which page a tap on the
 * progress track means.
 */
import { clampPage, type ContentsEntry } from './pdf-book';

const NOON = 12;

/** "2:15 PM", in the reader's own time. */
function clock(at: Date): string {
  const h = at.getHours();
  const hour = h % NOON === 0 ? NOON : h % NOON;
  const minutes = String(at.getMinutes()).padStart(2, '0');
  return `${hour}:${minutes} ${h < NOON ? 'AM' : 'PM'}`;
}

/** "Page 4 • 2:15 PM": the page a note is on and when it was written. */
export function noteStamp(note: { page: number; created_at: string }): string {
  const at = new Date(note.created_at);
  const page = `Page ${note.page}`;
  return Number.isNaN(at.getTime()) ? page : `${page} • ${clock(at)}`;
}

/** How far through the book the page is, in whole percent; 0 while the book loads. */
export function percentRead(page: number, pages: number): number {
  if (pages <= 0) return 0;
  return Math.round((Math.min(page, pages) / pages) * 100);
}

export interface NumberedEntry extends ContentsEntry {
  /** "2" for a chapter, "2.1" for a section in it. */
  number: string;
}

/** The book's contents numbered by chapter, and by section within a chapter. */
export function numberedContents(contents: readonly ContentsEntry[]): NumberedEntry[] {
  let chapter = 0;
  let section = 0;
  return contents.map((c) => {
    if (c.depth === 0) {
      chapter += 1;
      section = 0;
      return { ...c, number: String(chapter) };
    }
    section += 1;
    return { ...c, number: `${chapter}.${section}` };
  });
}

/** The page under a tap at x along a progress track of the given width. */
export function pageFromTrack(x: number, width: number, pages: number): number {
  if (width <= 0 || pages <= 0) return 1;
  return clampPage(Math.round((x / width) * pages), pages);
}
