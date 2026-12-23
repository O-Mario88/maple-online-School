/**
 * The Explore books rules of the learner's Digital Library: how a class is written, which classes a learner is
 * offered, how many cards fit a row, the pages of results, the orders they sort in, and the short lines a card and a
 * Continue reading card read. Pure, so the page and its tests share them.
 */
import type { ShelfType } from './hub';

export type Band = 'primary' | 'lower' | 'upper';
export type SortKey = 'recommended' | 'popular' | 'newest' | 'rating' | 'title';
export type PageMark = number | 'gap';

export const SORTS: readonly { key: SortKey; label: string }[] = [
  { key: 'recommended', label: 'Recommended' },
  { key: 'popular', label: 'Most read' },
  { key: 'newest', label: 'Newest' },
  { key: 'rating', label: 'Highest rated' },
  { key: 'title', label: 'Title A–Z' },
];

/** Senior 5 and 6 are upper secondary; Senior 1 to 4 lower secondary. */
const FIRST_UPPER_SENIOR = 5;
const BYTES_PER_MB = 1024 * 1024;
const SECONDS_PER_MINUTE = 60;
/** Pages either side of the current one that the page buttons keep. */
const PAGE_NEIGHBOURS = 1;
/** Up to this many pages, every page has a button. */
const ALL_PAGES_UP_TO = 7;

const TYPE_NAME: Readonly<Record<ShelfType, string>> = {
  'E-books': 'eBook',
  Audiobooks: 'Audiobook',
  Videos: 'Video',
  Articles: 'Notes',
  'Practice Papers': 'Practice paper',
  'Teacher Guides': 'Slides',
  Flashcards: 'Flashcards',
};

/** "Senior 3" → "S3", "Primary 6" → "P6"; any other name stays as it is. */
export function shortLevel(level: string): string {
  const m = /^(Primary|Senior) (\d)$/.exec(level);
  return m ? `${m[1][0]}${m[2]}` : level;
}

const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * A card's title without what the card already shows beside it: a leading "Subject:" (or "Subject -") naming the
 * book's own subject and a trailing "(S3)" or "(Senior 3)" naming its own class. Words that are the title itself stay.
 */
export function cardTitle(b: { title: string; subject: string; level: string }): string {
  let out = b.title.trim();
  if (b.subject) {
    const lead = new RegExp(`^${escapeRegExp(b.subject)}\\s*[:\\-–]\\s*(?=\\S)`, 'i');
    out = out.replace(lead, '');
  }
  if (b.level) {
    const names = [b.level, shortLevel(b.level)].map(escapeRegExp).join('|');
    out = out.replace(new RegExp(`\\s*\\((?:${names})\\)$`, 'i'), '');
  }
  return out || b.title;
}

/** Which part of school a class is in; null for a book for every level or a name it does not know. */
export function levelBand(level: string): Band | null {
  const m = /^(Primary|Senior) (\d)$/.exec(level);
  if (!m) return null;
  if (m[1] === 'Primary') return 'primary';
  return Number(m[2]) >= FIRST_UPPER_SENIOR ? 'upper' : 'lower';
}

/** The classes a reader is offered: those in the same part of school as their own classes, or all with none. */
export function classChoices(all: readonly string[], own: readonly string[]): string[] {
  const bands = new Set(own.map(levelBand).filter((b): b is Band => b !== null));
  if (bands.size === 0) return [...all];
  return all.filter((lv) => {
    const band = levelBand(lv);
    return band !== null && bands.has(band);
  });
}

/** How many cards of at least `min` wide fit `width` with `gap` between them; at least one, at most `max`. */
export function gridColumns(width: number, min: number, gap: number, max: number): number {
  const fit = Math.floor((width + gap) / (min + gap));
  return Math.max(1, Math.min(max, fit));
}

export interface Paged<T> {
  items: T[];
  page: number;
  pages: number;
  /** The first and last result shown, counted from 1; both 0 with none. */
  from: number;
  to: number;
  total: number;
}

/** One page of a list; a page past the end shows the last page. */
export function paginate<T>(list: readonly T[], page: number, size: number): Paged<T> {
  const total = list.length;
  const pages = Math.max(1, Math.ceil(total / size));
  const at = Math.min(Math.max(1, Math.floor(page)), pages);
  const start = (at - 1) * size;
  const items = list.slice(start, start + size);
  return { items, page: at, pages, from: total === 0 ? 0 : start + 1, to: start + items.length, total };
}

/** The page buttons: every page when few, otherwise the first, the last and the current page's neighbours. */
export function pageNumbers(page: number, pages: number): PageMark[] {
  if (pages <= ALL_PAGES_UP_TO) return Array.from({ length: pages }, (_, i) => i + 1);
  const keep = new Set([1, pages]);
  for (let p = page - PAGE_NEIGHBOURS; p <= page + PAGE_NEIGHBOURS; p += 1) if (p >= 1 && p <= pages) keep.add(p);
  if (page === 1) keep.add(2);
  if (page === pages) keep.add(pages - 1);
  const sorted = [...keep].sort((a, b) => a - b);
  return sorted.flatMap((p, i): PageMark[] => (i > 0 && p - sorted[i - 1] > 1 ? ['gap', p] : [p]));
}

interface Sortable {
  id: string;
  title: string;
  views: number;
  rating: number;
  /** When it was added (milliseconds), for Newest. */
  added?: number;
}

/** The books in the chosen order, as a new list: Recommended keeps the recommended ones first, in their order. */
export function sortBooks<T extends Sortable>(books: readonly T[], key: SortKey, recommended: readonly string[]): T[] {
  const list = [...books];
  switch (key) {
    case 'recommended': {
      const rank = (b: T) => {
        const i = recommended.indexOf(b.id);
        return i === -1 ? recommended.length : i;
      };
      return list.sort((a, b) => rank(a) - rank(b) || b.rating - a.rating);
    }
    case 'popular':
      return list.sort((a, b) => b.views - a.views);
    case 'newest':
      return list.sort((a, b) => (b.added ?? 0) - (a.added ?? 0));
    case 'rating':
      return list.sort((a, b) => b.rating - a.rating);
    case 'title':
      return list.sort((a, b) => a.title.localeCompare(b.title));
  }
}

interface Formatted {
  type: ShelfType;
  /** How it opens: "PDF", "Video", "Web link". */
  format?: string;
  sizeBytes?: number;
  minutes?: number;
}

/** A card's format line: "PDF · 2.4 MB", "Video · 12 min", or the kind of resource. */
export function formatLine(b: Formatted): string {
  const name = b.format ?? TYPE_NAME[b.type];
  if (b.minutes) return `${name} · ${b.minutes} min`;
  if (b.sizeBytes) return `${name} · ${(b.sizeBytes / BYTES_PER_MB).toFixed(1)} MB`;
  return name;
}

const clock = (seconds: number) => `${Math.floor(seconds / SECONDS_PER_MINUTE)}:${String(Math.floor(seconds % SECONDS_PER_MINUTE)).padStart(2, '0')}`;

/** Where a learner left something: "Page 65 · 65% read", or for a video "8:24 in · 56% watched". */
export function progressLine(progress: number, position: number, type: ShelfType): string {
  const pct = Math.round(progress * 100);
  if (type === 'Videos' || type === 'Audiobooks') {
    const share = `${pct}% ${type === 'Videos' ? 'watched' : 'heard'}`;
    return position > 0 ? `${clock(position)} in · ${share}` : share;
  }
  return position > 0 ? `Page ${position} · ${pct}% read` : `${pct}% read`;
}
