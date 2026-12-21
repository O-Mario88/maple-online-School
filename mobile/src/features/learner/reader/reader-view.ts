/**
 * The continuous-scroll reader's arithmetic, kept apart from the DOM so it is tested on its own: where the
 * learner is in a book that scrolls, a highlight measured from a selection, search within the book, the
 * contents as units that open and close, the dictionary's answer, and the one link a book may be shared by.
 */
import type { ContentsEntry } from './pdf-book';

/** A place in the book: a page and how far down it (0 at its top, 1 at its foot). */
export interface ReadingSpot {
  page: number;
  offset: number;
}

/** The reading line sits a third of the way down the screen: the line the learner's eyes are on. */
const READING_LINE = 1 / 3;

/** A scroll position is a whole number of pixels, so a page's top can fall this far below the reading line it was sent to. */
const PIXEL = 1;

const round = (value: number, places: number): number => {
  const scale = 10 ** places;
  return Math.round(value * scale) / scale;
};

const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));

/** The page under the reading line and how far into it, for pages starting at tops, each height tall. */
export function pageAt(tops: readonly number[], height: number, scrollTop: number, viewport: number): ReadingSpot {
  if (tops.length === 0 || height <= 0) return { page: 1, offset: 0 };
  const line = scrollTop + viewport * READING_LINE;
  let index = 0;
  for (let i = 0; i < tops.length; i += 1) {
    if (tops[i] <= line + PIXEL) index = i;
    else break;
  }
  return { page: index + 1, offset: round(clamp((line - tops[index]) / height, 0, 1), 3) };
}

/** Where to scroll so the reading line falls on a spot again. */
export function scrollFor(tops: readonly number[], height: number, spot: ReadingSpot, viewport: number): number {
  if (tops.length === 0) return 0;
  const index = clamp(Math.round(spot.page), 1, tops.length) - 1;
  const at = tops[index] + clamp(spot.offset, 0, 1) * height - viewport * READING_LINE;
  return Math.max(0, Math.round(at));
}

/**
 * The pages to draw, first and last (1-based): those within a screen above what is showing and two below,
 * so a page is ready before it scrolls in. [1, 0] when there are none.
 */
export function pagesNear(tops: readonly number[], height: number, scrollTop: number, viewport: number): [number, number] {
  const low = scrollTop - viewport;
  const high = scrollTop + 2 * viewport;
  const first = tops.findIndex((top) => top + height >= low);
  if (first < 0) return [1, 0];
  let last = first;
  while (last + 1 < tops.length && tops[last + 1] <= high) last += 1;
  return [first + 1, last + 1];
}

/** A box on the page as fractions of it: x, y, width, height. */
export type PageRect = [number, number, number, number];

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Anything narrower or shorter than this, in pixels, is a sliver the browser adds at line ends. */
const SLIVER = 1;

const sameLine = (a: Box, b: Box): boolean => Math.abs(a.top + a.height / 2 - (b.top + b.height / 2)) < Math.min(a.height, b.height) / 2;

const join = (a: Box, b: Box): Box => {
  const left = Math.min(a.left, b.left);
  const top = Math.min(a.top, b.top);
  return {
    left,
    top,
    width: Math.max(a.left + a.width, b.left + b.width) - left,
    height: Math.max(a.top + a.height, b.top + b.height) - top,
  };
};

/** The boxes of a selection on a page, one per line, measured in fractions of the page and kept on it. */
export function selectionBoxes(rects: readonly Box[], page: Box): PageRect[] {
  if (page.width <= 0 || page.height <= 0) return [];
  const lines = rects
    .filter((r) => r.width >= SLIVER && r.height >= SLIVER)
    .reduce<Box[]>((joined, r) => {
      const at = joined.findIndex((line) => sameLine(line, r));
      return at < 0 ? [...joined, r] : joined.map((line, i) => (i === at ? join(line, r) : line));
    }, []);
  return lines.flatMap((r): PageRect[] => {
    const x0 = clamp((r.left - page.left) / page.width, 0, 1);
    const x1 = clamp((r.left + r.width - page.left) / page.width, 0, 1);
    const y0 = clamp((r.top - page.top) / page.height, 0, 1);
    const y1 = clamp((r.top + r.height - page.top) / page.height, 0, 1);
    const box: PageRect = [round(x0, 4), round(y0, 4), round(x1 - x0, 4), round(y1 - y0, 4)];
    return box[2] > 0 && box[3] > 0 ? [box] : [];
  });
}

export interface SearchHit {
  page: number;
  count: number;
  snippet: string;
}

/** The fewest letters search looks for. */
export const MIN_SEARCH = 2;
const SNIPPET = 60;
const LEAD = 20;

const snippetAround = (text: string, at: number): string => {
  let start = Math.max(0, Math.min(at - LEAD, text.length - SNIPPET));
  if (start > 0) start = text.indexOf(' ', start) + 1 || start;
  let piece = text.slice(start, start + SNIPPET);
  const cut = start + SNIPPET < text.length;
  if (cut && piece.lastIndexOf(' ') > 0) piece = piece.slice(0, piece.lastIndexOf(' '));
  return `${start > 0 ? '…' : ''}${piece.trim()}${cut ? '…' : ''}`;
};

/** Every page holding the words, ignoring case, with how often and the words in context. */
export function searchPages(pageTexts: readonly string[], query: string): SearchHit[] {
  const needle = query.trim().toLowerCase();
  if (needle.length < MIN_SEARCH) return [];
  return pageTexts.flatMap((raw, i): SearchHit[] => {
    const text = raw.replace(/\s+/g, ' ').trim();
    const lower = text.toLowerCase();
    const first = lower.indexOf(needle);
    if (first < 0) return [];
    let count = 0;
    for (let at = first; at >= 0; at = lower.indexOf(needle, at + needle.length)) count += 1;
    return [{ page: i + 1, count, snippet: snippetAround(text, first) }];
  });
}

export interface ContentsChapter {
  number: string;
  title: string;
  page: number;
}

export interface ContentsUnit extends ContentsChapter {
  /** The unit's last page: the page before the next unit starts, or Infinity for the last unit. */
  last: number;
  chapters: ContentsChapter[];
}

/** The book's contents as numbered units, each with its numbered chapters under it. */
export function contentsTree(contents: readonly ContentsEntry[]): ContentsUnit[] {
  const units = contents.reduce<ContentsUnit[]>((tree, entry) => {
    const current = tree[tree.length - 1];
    if (entry.depth === 0 || !current) {
      const number = String(tree.length + 1);
      return [...tree, { number, title: entry.title, page: entry.page, last: Infinity, chapters: [] }];
    }
    const chapter = { number: `${current.number}.${current.chapters.length + 1}`, title: entry.title, page: entry.page };
    return [...tree.slice(0, -1), { ...current, chapters: [...current.chapters, chapter] }];
  }, []);
  return units.map((unit, i) => (i + 1 < units.length ? { ...unit, last: units[i + 1].page - 1 } : unit));
}

/** The one word to look up in a selection, lowercased without the punctuation around it, or null. */
export function lookupWord(selection: string): string | null {
  const word = selection.trim().replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '');
  if (!word || !/^[\p{L}'’-]+$/u.test(word)) return null;
  return word.toLowerCase();
}

export interface Sense {
  part: string;
  definitions: string[];
  example: string | null;
}

export interface Definitions {
  word: string;
  phonetic: string | null;
  senses: Sense[];
}

/** The most meanings shown for one part of speech. */
const MAX_DEFINITIONS = 4;

interface OpenMeaning {
  partOfSpeech?: unknown;
  definitions?: { definition?: unknown; example?: unknown }[];
}

interface OpenEntry {
  word?: unknown;
  phonetic?: unknown;
  phonetics?: { text?: unknown }[];
  meanings?: OpenMeaning[];
}

const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value.trim() : null);

const senseFrom = (meaning: OpenMeaning): Sense[] => {
  const part = text(meaning.partOfSpeech);
  const defs = Array.isArray(meaning.definitions) ? meaning.definitions : [];
  const definitions = defs.map((d) => text(d?.definition)).filter((d): d is string => d !== null);
  if (!part || definitions.length === 0) return [];
  const example = defs.map((d) => text(d?.example)).find((e) => e !== null) ?? null;
  return [{ part, definitions: definitions.slice(0, MAX_DEFINITIONS), example }];
};

/** The open dictionary's answer (dictionaryapi.dev) as meanings by part of speech, or null when it has none. */
export function definitionsFrom(answer: unknown): Definitions | null {
  if (!Array.isArray(answer) || answer.length === 0) return null;
  const entries = answer as OpenEntry[];
  const word = text(entries[0]?.word);
  if (!word) return null;
  const phonetic = text(entries[0].phonetic) ?? (entries[0].phonetics ?? []).map((p) => text(p?.text)).find((p) => p !== null) ?? null;
  const senses = entries.flatMap((e) => (Array.isArray(e?.meanings) ? e.meanings.flatMap(senseFrom) : []));
  return senses.length > 0 ? { word, phonetic, senses } : null;
}

/** The only link a book is shared by: its page in Maple. Null when Maple's address is unknown. */
export function shareLink(origin: string, itemId: string): string | null {
  const base = origin.trim().replace(/\/+$/, '');
  if (!base || !itemId) return null;
  return `${base}/learn/library/${encodeURIComponent(itemId)}`;
}

const packed = (pieces: readonly string[], max: number, joiner: string): string[] =>
  pieces.reduce<string[]>((out, piece) => {
    const last = out[out.length - 1];
    if (last !== undefined && last.length + joiner.length + piece.length <= max) return [...out.slice(0, -1), `${last}${joiner}${piece}`];
    return [...out, piece];
  }, []);

/** Text to read aloud in pieces of a sentence or so, none longer than max unless a single word is. */
export function speechChunks(text: string, max: number): string[] {
  const sentences = text.replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+/).filter(Boolean);
  const pieces = sentences.flatMap((s) => (s.length <= max ? [s] : packed(s.split(' '), max, ' ')));
  return packed(pieces, max, ' ');
}
