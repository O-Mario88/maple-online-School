/**
 * The learner's Digital Library page on the API: library items, the learner's unfinished reading
 * and the reading their teachers set, shaped as the designed page draws them (lib/library/hub.ts).
 *
 * The API has no cover art, ratings or usage figures yet, so books draw a plain tile, show only
 * who uploaded them, and there is no "Popular" shelf. Filters list only what the items use.
 */
import type { IconName } from '@/lib/icons';

import type { LibraryHub, ShelfBook, ShelfType } from './hub';
import { type AssignedReading, type ContinueItem, coverSource, itemHref, type LibraryItem } from './library';

/** Books on each curated shelf and in the side column. */
const SHELF_SIZE = 6;
const GENERAL = 'General';
const NURSERY = 'Nursery';
const NURSERY_CLASSES: readonly string[] = ['Baby Class', 'Middle Class', 'Top Class'];

/** The classes Maple teaches: Primary 4 to Senior 6 (API migration 00073). */
const FIRST_PRIMARY = 4;
const LAST_PRIMARY = 7;
const SENIOR_CLASSES = 6;

/** Every level button, Primary 4 to Senior 6. */
export const SHELF_LEVELS: readonly string[] = [
  ...Array.from({ length: LAST_PRIMARY - FIRST_PRIMARY + 1 }, (_, i) => `Primary ${FIRST_PRIMARY + i}`),
  ...Array.from({ length: SENIOR_CLASSES }, (_, i) => `Senior ${i + 1}`),
];

const TYPE_OF: Readonly<Record<string, ShelfType>> = {
  textbook: 'E-books',
  video: 'Videos',
  audio: 'Audiobooks',
  notes: 'Articles',
  article: 'Articles',
  worksheet: 'Practice Papers',
  mock_exam: 'Practice Papers',
  past_paper: 'Practice Papers',
  slides: 'Teacher Guides',
  teacher_guide: 'Teacher Guides',
  flashcards: 'Flashcards',
};
const TYPE_ORDER: readonly ShelfType[] = ['E-books', 'Audiobooks', 'Videos', 'Articles', 'Practice Papers', 'Teacher Guides', 'Flashcards'];

const LANGUAGE: Readonly<Record<string, string>> = { en: 'English', lg: 'Luganda', fr: 'French', sw: 'Swahili' };

const SUBJECT_ICON: Readonly<Record<string, IconName>> = {
  Mathematics: 'calculator',
  English: 'book',
  Science: 'flask',
  'Integrated Science': 'flask',
  'Social Studies': 'globe',
  ICT: 'cpu',
  'Life Skills': 'heart',
  'Religious Education': 'star',
  'Christian Religious Education': 'star',
};
const SUBJECT_TAG: Readonly<Record<string, string>> = { 'Religious Education': 'R.E.', 'Christian Religious Education': 'R.E.' };

/**
 * "P6" → "Primary 6", "S2" → "Senior 2"; an item made for a nursery class before Maple stopped teaching them reads
 * "Nursery"; long names pass through; "" stays "" (every level).
 */
export function shelfLevel(name: string): string {
  const short = /^([PS])(\d)$/.exec(name.trim());
  if (short) return `${short[1] === 'P' ? 'Primary' : 'Senior'} ${short[2]}`;
  if (NURSERY_CLASSES.includes(name)) return NURSERY;
  return name;
}

const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
const firstSeen = (values: readonly string[]) => [...new Set(values)];
const newest = (i: LibraryItem) => Date.parse(i.published_at ?? i.created_at) || 0;

function toBook(item: LibraryItem, apiBase: string): ShelfBook {
  const subject = item.subject_name || GENERAL;
  return {
    id: item.id,
    title: item.title,
    subject,
    tag: SUBJECT_TAG[subject] ?? subject,
    level: shelfLevel(item.class_level_name),
    topic: item.topic_name || item.supplementary_topic || undefined,
    type: TYPE_OF[item.content_type] ?? 'Articles',
    language: LANGUAGE[item.language] ?? 'Other',
    publisher: item.owner_type === 'platform_admin' ? 'Maple' : 'Your school',
    cover: coverSource(item.cover, apiBase),
    uploader: item.uploader_name,
    views: 0,
    rating: 0,
    likes: 0,
    comments: 0,
    source: { href: itemHref(item, apiBase) },
    approved: item.approved,
  };
}

function subjectsOf(books: readonly ShelfBook[]): LibraryHub['subjects'] {
  const counts = new Map<string, number>();
  for (const b of books) counts.set(b.subject, (counts.get(b.subject) ?? 0) + 1);
  return [...counts]
    .sort(([a, x], [b, y]) => (a === GENERAL ? 1 : b === GENERAL ? -1 : y - x || a.localeCompare(b)))
    .map(([name, n]) => ({ name, count: plural(n, 'resource'), icon: SUBJECT_ICON[name] ?? 'library' }));
}

function typeCounts(books: readonly ShelfBook[]): (readonly [string, number])[] {
  return TYPE_ORDER.map((t) => [t, books.filter((b) => b.type === t).length] as const)
    .filter(([, n]) => n > 0)
    .sort(([, x], [, y]) => y - x);
}

interface LibrarySources {
  items: readonly LibraryItem[];
  continueReading: readonly ContinueItem[];
  assigned: readonly AssignedReading[];
  apiBase: string;
}

export function libraryHubFrom({ items, continueReading, assigned, apiBase }: LibrarySources): LibraryHub {
  const books = items.map((i) => toBook(i, apiBase));
  const booksById = new Map(books.map((b) => [b.id, b]));
  const known = new Set(books.map((b) => b.id));
  const featuredFirst = [...items].sort((a, b) => Number(b.is_featured) - Number(a.is_featured));
  const toRead = assigned.filter((a) => !a.is_completed);
  const finished = assigned.filter((a) => a.is_completed && known.has(a.item));
  const unfinished = continueReading.filter((c) => known.has(c.item));
  return {
    books,
    hero: null,
    subjects: subjectsOf(books),
    levels: SHELF_LEVELS,
    recommended: featuredFirst.slice(0, SHELF_SIZE).map((i) => i.id),
    newArrivals: [...items].sort((a, b) => newest(b) - newest(a)).slice(0, SHELF_SIZE).map((i) => i.id),
    popular: [],
    teacherPicks: firstSeen(assigned.map((a) => a.item).filter((id) => known.has(id))).slice(0, SHELF_SIZE),
    continue: unfinished.slice(0, SHELF_SIZE).map((c) => ({ id: c.item, progress: Math.min(1, Number(c.completion_percentage) / 100 || 0), thumb: booksById.get(c.item)?.cover ?? null })),
    completed: finished.slice(0, SHELF_SIZE).map((a) => ({ id: a.item, on: '', thumb: booksById.get(a.item)?.cover ?? null })),
    myLibrary: [
      { title: 'All Resources', meta: plural(books.length, 'item'), icon: 'library' },
      { title: 'Assigned Reading', meta: `${toRead.length} to read`, icon: 'clipboard' },
      { title: 'Continue Reading', meta: `${unfinished.length} in progress`, icon: 'bookmark' },
      { title: 'Completed', meta: `${finished.length} finished`, icon: 'check' },
    ],
    filters: {
      types: typeCounts(books),
      languages: firstSeen(books.map((b) => b.language)),
      publishers: firstSeen(books.map((b) => b.publisher)),
    },
  };
}
