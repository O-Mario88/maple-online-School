/**
 * How a Maple Editions cover looks for a book with no artwork of its own: a deep ground and an accent picked steadily
 * from the book's id (so a cover never changes between visits), and a line drawing of the subject. A title's own words
 * pick a closer picture where they name one (quadratics draw a parabola, map reading a compass).
 */
import { CoverPalette } from '@/constants/cover-palette';

export const MOTIFS = ['parabola', 'line', 'sine', 'atom', 'flask', 'lattice', 'leaf', 'cells', 'compass', 'mountains', 'arches', 'nib', 'book', 'circuit', 'rays', 'bars', 'check', 'rings'] as const;
export type Motif = (typeof MOTIFS)[number];

export interface CoverStyle {
  ground: string;
  accent: string;
  motif: Motif;
}

interface CoverBook {
  id: string;
  title: string;
  subject: string;
  type?: string;
}

/** A title's words that name a closer picture than its subject's, checked in order. */
const BY_TITLE: readonly (readonly [RegExp, Motif])[] = [
  [/past paper|practice|mock|revision|question bank|marking/i, 'check'],
  [/quadratic|parabola/i, 'parabola'],
  [/trigonometr|function|wave|sound|light/i, 'sine'],
  [/map|fieldwork|navigation/i, 'compass'],
  [/landform|relief|earth|environment|uganda|africa/i, 'mountains'],
  [/bond|structure|stoichiometr|mole/i, 'lattice'],
  [/cell|respiration|tissue/i, 'cells'],
  [/finance|econom|business|trade/i, 'bars'],
  [/network|hardware|digital|database|spreadsheet|web/i, 'circuit'],
  [/essay|writing|poetry|composition/i, 'nib'],
];

const BY_SUBJECT: Readonly<Record<string, Motif>> = {
  Mathematics: 'line',
  Physics: 'atom',
  Chemistry: 'flask',
  Biology: 'leaf',
  'Integrated Science': 'atom',
  'General Science': 'atom',
  Science: 'atom',
  Agriculture: 'leaf',
  Geography: 'mountains',
  'Social Studies': 'mountains',
  History: 'arches',
  'History and Political Education': 'arches',
  English: 'book',
  Literature: 'book',
  'Literature in English': 'book',
  ICT: 'circuit',
  'Religious Education': 'rays',
  'Christian Religious Education': 'rays',
  'Islamic Religious Education': 'rays',
  Entrepreneurship: 'bars',
  Economics: 'bars',
};

/** A small steady number from a string. */
function seed(text: string): number {
  let h = 7;
  for (const c of text) h = (h * 31 + c.charCodeAt(0)) % 1_000_003;
  return h;
}

/** Divides the seed before picking the accent, so the accent doesn't move in step with the ground. */
const ACCENT_SHIFT = 7;

export function coverStyle(b: CoverBook): CoverStyle {
  const n = seed(b.id + b.title);
  const ground = CoverPalette.grounds[n % CoverPalette.grounds.length];
  const accent = CoverPalette.accents[Math.floor(n / ACCENT_SHIFT) % CoverPalette.accents.length];
  const exam = b.type === 'Practice Papers';
  const byTitle = BY_TITLE.find(([re]) => re.test(b.title))?.[1];
  const motif: Motif = exam ? 'check' : (byTitle ?? BY_SUBJECT[b.subject] ?? 'rings');
  return { ground, accent, motif };
}

/** The title's size as a share of the cover's width, and the share of the width its words may take (inside the margins). */
const TITLE_RATIO = 0.118;
const TEXT_SHARE = 0.84;
/** A bold book serif's widest run of letters, per letter, as a share of its size. */
const SERIF_LETTER = 0.62;
const MIN_TITLE = 8;

/** The cover title's size: the usual share of the width, made smaller when the longest word would not fit on a line. */
export function coverTitleSize(title: string, width: number): number {
  const usual = Math.round(width * TITLE_RATIO);
  const longest = Math.max(1, ...title.split(/\s+/).map((w) => w.length));
  const fits = Math.floor((width * TEXT_SHARE) / (longest * SERIF_LETTER));
  return Math.max(MIN_TITLE, Math.min(usual, fits));
}
