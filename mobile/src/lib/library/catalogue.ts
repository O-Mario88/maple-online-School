/**
 * The library's catalogue in the look Edwin chose on 25 Dec 2026 (a bookshop's layout, without its prices): the tabs
 * across the top, the words on each book's open button and its row of stars. Pure, so the page and its tests share
 * them.
 */
import type { ShelfType } from './hub';

export type CatalogueTab = 'for-you' | 'new' | 'most-read' | 'top-rated';

export const CATALOGUE_TABS: readonly { key: CatalogueTab; label: string }[] = [
  { key: 'for-you', label: 'For You' },
  { key: 'new', label: 'New Releases' },
  { key: 'most-read', label: 'Most Read' },
  { key: 'top-rated', label: 'Top Rated' },
];

export const MAX_STARS = 5;

interface Ranked {
  id: string;
  views: number;
  rating: number;
  /** When it was published (milliseconds). */
  added?: number;
}

/** What For You puts first, in this order: books the learner has started, their teachers' picks, the recommended. */
export interface ForYou {
  started: readonly string[];
  teacherPicks: readonly string[];
  recommended: readonly string[];
}

/** The books in a tab's order, as a new list. */
export function tabOrder<T extends Ranked>(books: readonly T[], tab: CatalogueTab, mine: ForYou): T[] {
  const list = [...books];
  switch (tab) {
    case 'new':
      return list.sort((a, b) => (b.added ?? 0) - (a.added ?? 0));
    case 'most-read':
      return list.sort((a, b) => b.views - a.views);
    case 'top-rated':
      return list.sort((a, b) => b.rating - a.rating);
    case 'for-you': {
      const firsts = [mine.started, mine.teacherPicks, mine.recommended];
      const rank = (id: string) => {
        for (let group = 0; group < firsts.length; group += 1) {
          const at = firsts[group].indexOf(id);
          if (at !== -1) return group * books.length + at;
        }
        return firsts.length * books.length;
      };
      return list.sort((a, b) => rank(a.id) - rank(b.id) || b.rating - a.rating);
    }
  }
}

const OPEN_WORDS: Readonly<Record<ShelfType, string>> = {
  'E-books': 'Read',
  Articles: 'Read notes',
  Videos: 'Watch',
  Audiobooks: 'Listen',
  'Practice Papers': 'Open paper',
  'Teacher Guides': 'Open',
  Flashcards: 'Practise',
};

/** The words on a card's open button: Continue once started, otherwise what the learner will do with it. */
export function openLabel(type: ShelfType, started: boolean): string {
  return started ? 'Continue' : OPEN_WORDS[type];
}

/** A rating out of five as whole stars, rounded to the nearest. */
export function starsOf(rating: number): number {
  return Math.min(MAX_STARS, Math.max(0, Math.round(rating)));
}

/** How a row of cards is fitted: the narrowest a card may be, the most to a row, and the space between them. */
export interface RowFit {
  minWidth: number;
  max: number;
  gap: number;
}

/**
 * How many columns a row of cards takes: as many as the width allows, but never more than there are cards, so two
 * cards share a wide row rather than leaving an empty slot beside them.
 */
export function rowColumns(width: number, count: number, fit: RowFit): number {
  const room = Math.floor((width + fit.gap) / (fit.minWidth + fit.gap));
  return Math.max(1, Math.min(fit.max, room, count));
}
