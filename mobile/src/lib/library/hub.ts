/**
 * What the learner's Digital Library page draws: its books, subject tiles, shelves and side
 * column. The design build fills it from sample data (mock/library-hub.ts); real builds fill it
 * from the library API (lib/library/hub-from-api.ts).
 */
import type { Engagement } from '@/lib/engagement';
import type { IconArt } from '@/components/picture';
import type { IconName } from '@/lib/icons';

/** An uploaded thumbnail ({ uri }) or bundled cover asset (number), or null when none. */
export type CoverArt = number | { uri: string } | null;

/**
 * A picture on the page: a bundled image (number), an uploaded thumbnail ({ uri }), a vector
 * icon drawn in a soft tile, or none (a plain tile).
 */
export type Art = CoverArt | IconName | IconArt;

export type ShelfType = 'E-books' | 'Audiobooks' | 'Videos' | 'Articles' | 'Practice Papers' | 'Teacher Guides' | 'Flashcards';

export interface ShelfBook extends Engagement {
  id: string;
  title: string;
  subject: string;
  /** The short tag on the cover card, e.g. "R.E.". */
  tag: string;
  level: string;
  /** The official NCDC topic this resource aligns with, when placed on the syllabus. */
  topic?: string;
  type: ShelfType;
  language: string;
  publisher: string;
  /** The uploaded thumbnail or bundled cover image; none draws a tile in the subject's colour. */
  cover: CoverArt;
  /**
   * A book from the library API: where it opens (its file or link, or null when it has neither).
   * Such books have no views, ratings, likes or comments yet, so the page shows only who uploaded them.
   */
  source?: { href: string | null };
  /** A library API item a school or Maple reviewer approved against the curriculum and the checklist. */
  approved?: boolean;
  /** How it opens ("PDF", "Video", "Web link"), for the card's format line; none names the kind of resource. */
  format?: string;
  /** A video's or recording's length in whole minutes. */
  minutes?: number;
  /** The size of the file Maple holds for it. */
  sizeBytes?: number;
  /** When it was published (milliseconds), for Newest. */
  added?: number;
  /** The reader added it to My Books. */
  saved?: boolean;
}

export interface LibraryHub {
  books: readonly ShelfBook[];
  subjects: readonly { name: string; count: string; icon: Art }[];
  levels: readonly string[];
  /** The reader's own classes ("Senior 3"); the class choices keep to their part of school. None for staff. */
  ownLevels: readonly string[];
  recommended: readonly string[];
  /** Reading progress (0 to 1) and where it was left (a page, or a video's second), with the thumbnails. */
  continue: readonly { id: string; progress: number; thumb: CoverArt; position?: number }[];
  completed: readonly { id: string; on: string; thumb: CoverArt }[];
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
