/**
 * What the learner's Digital Library page draws: its books, subject tiles, shelves and side
 * column. The design build fills it from sample data (mock/library-hub.ts); real builds fill it
 * from the library API (lib/library/hub-from-api.ts).
 */
import type { Engagement } from '@/lib/engagement';
import type { IconName } from '@/lib/icons';

/**
 * A picture on the page: a bundled image (typed as a number; on the web it is an object), a vector
 * icon drawn in a soft tile, or none (a plain tile).
 */
export type Art = number | IconName | null;

export type ShelfType = 'E-books' | 'Audiobooks' | 'Videos' | 'Articles' | 'Practice Papers' | 'Teacher Guides' | 'Flashcards';

export interface ShelfBook extends Engagement {
  id: string;
  title: string;
  subject: string;
  /** The short tag on the cover card, e.g. "R.E.". */
  tag: string;
  level: string;
  type: ShelfType;
  language: string;
  publisher: string;
  /** The cover image; none draws a tile in the subject's colour. */
  cover: number | null;
  /**
   * A book from the library API: where it opens (its file or link, or null when it has neither).
   * Such books have no views, ratings, likes or comments yet, so the page shows only who uploaded them.
   */
  source?: { href: string | null };
  /** A library API item a school or Maple reviewer approved against the curriculum and the checklist. */
  approved?: boolean;
}

export interface LibraryHub {
  books: readonly ShelfBook[];
  /** The hero photograph; none leaves the hero's navy ground. */
  hero: number | null;
  subjects: readonly { name: string; count: string; icon: Art }[];
  levels: readonly string[];
  recommended: readonly string[];
  /** Reading progress (0 to 1), with the small square thumbnails the side column uses. */
  continue: readonly { id: string; progress: number; thumb: number | null }[];
  completed: readonly { id: string; on: string; thumb: number | null }[];
  popular: readonly string[];
  newArrivals: readonly string[];
  teacherPicks: readonly string[];
  myLibrary: readonly { title: string; meta: string; icon: Art }[];
  filters: {
    types: readonly (readonly [string, number])[];
    languages: readonly string[];
    publishers: readonly string[];
  };
}
