/**
 * The learner's Digital Library page on the API: library items with their views, likes, comments and
 * rating, the learner's unfinished reading, the reading their teachers set and their shelf (My Books,
 * bookmarks, notes, finished reading, their class levels and each subject's resources from before),
 * shaped as the designed page draws them (lib/library/hub.ts). Filters list only what the items use.
 */
import { type IconArt, iconArt } from '@/components/picture';

import type { LibraryHub, ShelfBook, ShelfType } from './hub';
import { type AssignedReading, type ContinueItem, coverSource, itemHref, type LibraryItem, type LibraryShelf } from './library';

/** Books on each curated shelf. */
const SHELF_SIZE = 6;
/** Books the side column's Continue Reading lists. */
const CONTINUE_SIZE = 3;
/** Books the side column's Completed lists: the shelf's newest. */
const COMPLETED_SIZE = 3;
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

/** Each subject's tile as the design draws it (mock/icon-art.ts): sciences in teal flasks, humanities in amber globes. */
const SCIENCE = iconArt('flask', 'teal');
const HUMANITIES = iconArt('globe', 'amber');
const FAITH = iconArt('heart', 'slate');
const SUBJECT_ICON: Readonly<Record<string, IconArt>> = {
  Mathematics: iconArt('calculator', 'blue'),
  English: iconArt('book', 'green'),
  Science: SCIENCE,
  'Integrated Science': SCIENCE,
  Biology: SCIENCE,
  Physics: SCIENCE,
  Chemistry: SCIENCE,
  'Social Studies': HUMANITIES,
  Geography: HUMANITIES,
  History: HUMANITIES,
  ICT: iconArt('screen', 'blue'),
  'Life Skills': iconArt('leaf', 'green'),
  'Religious Education': FAITH,
  'Christian Religious Education': FAITH,
};
const OTHER_SUBJECT = iconArt('book', 'blue');
/** A subject's icon tile, as the library and the learner's Skill Tree draw it. */
export const subjectArt = (name: string): IconArt => SUBJECT_ICON[name] ?? OTHER_SUBJECT;
const SUBJECT_TAG: Readonly<Record<string, string>> = { 'Religious Education': 'R.E.', 'Christian Religious Education': 'R.E.' };
/** The curriculum's long subject names, as the library names them. */
const SUBJECT_NAME: Readonly<Record<string, string>> = { 'Information and Communication Technology': 'ICT' };
const subjectName = (name: string) => SUBJECT_NAME[name] ?? name;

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

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
const finishedOn = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'Africa/Kampala' });
const firstSeen = (values: readonly string[]) => [...new Set(values)];
const newest = (i: LibraryItem) => Date.parse(i.published_at ?? i.created_at) || 0;
const SECONDS_PER_MINUTE = 60;
const VIDEO_TYPES: readonly string[] = ['video'];
const AUDIO_TYPES: readonly string[] = ['audio'];

/** How an item opens: Maple's PDF, a video or recording, or a link elsewhere. */
function formatOf(item: LibraryItem): string | undefined {
  if (VIDEO_TYPES.includes(item.content_type)) return 'Video';
  if (AUDIO_TYPES.includes(item.content_type)) return 'Audio';
  if (item.file_url) return 'PDF';
  if (item.external_url) return 'Web link';
  return undefined;
}

function toBook(item: LibraryItem, apiBase: string): ShelfBook {
  const subject = subjectName(item.subject_name) || GENERAL;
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
    views: item.views,
    rating: item.rating ?? 0,
    likes: item.likes,
    comments: item.comments,
    source: { href: itemHref(item, apiBase) },
    approved: item.approved,
    format: formatOf(item),
    minutes: item.duration_seconds ? Math.max(1, Math.round(item.duration_seconds / SECONDS_PER_MINUTE)) : undefined,
    added: newest(item),
    saved: item.saved,
  };
}

/** The catalogue's subjects in its order, with their resources from before and the books here; then the rest, most first. */
function subjectsOf(books: readonly ShelfBook[], catalogue: LibraryShelf['subjects']): LibraryHub['subjects'] {
  const counts = new Map<string, number>();
  for (const b of books) counts.set(b.subject, (counts.get(b.subject) ?? 0) + 1);
  const listed = [...catalogue].sort((a, b) => a.position - b.position).map((s) => [subjectName(s.name), s.brought_forward] as const);
  const named = new Set(listed.map(([name]) => name));
  const rest = [...counts]
    .filter(([name]) => !named.has(name))
    .sort(([a, x], [b, y]) => (a === GENERAL ? 1 : b === GENERAL ? -1 : y - x || a.localeCompare(b)));
  return [...listed.map(([name, before]) => [name, before + (counts.get(name) ?? 0)] as const), ...rest].map(([name, n]) => ({
    name,
    count: plural(n, 'resource'),
    icon: subjectArt(name),
  }));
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
  shelf: LibraryShelf;
  apiBase: string;
}

/** Items at the learner's own class levels first, then featured ones, then the best rated; the API's order within. */
function recommendedFrom(items: readonly LibraryItem[], levels: readonly string[]): string[] {
  const score = (i: LibraryItem) => (levels.includes(i.class_level_name) ? 4 : 0) + (i.is_featured ? 2 : 0);
  return [...items]
    .sort((a, b) => score(b) - score(a) || (b.rating ?? 0) - (a.rating ?? 0))
    .slice(0, SHELF_SIZE)
    .map((i) => i.id);
}

export function libraryHubFrom({ items, continueReading, assigned, shelf, apiBase }: LibrarySources): LibraryHub {
  const books = items.map((i) => toBook(i, apiBase));
  const booksById = new Map(books.map((b) => [b.id, b]));
  const known = new Set(books.map((b) => b.id));
  const finished = shelf.finished.filter((f) => known.has(f.item));
  const unfinished = continueReading.filter((c) => known.has(c.item));
  return {
    books,
    subjects: subjectsOf(books, shelf.subjects),
    levels: SHELF_LEVELS,
    ownLevels: firstSeen(shelf.levels.map(shelfLevel).filter(Boolean)),
    recommended: recommendedFrom(items, shelf.levels),
    newArrivals: [...items].sort((a, b) => newest(b) - newest(a)).slice(0, SHELF_SIZE).map((i) => i.id),
    popular: items
      .filter((i) => i.views_this_month > 0)
      .sort((a, b) => b.views_this_month - a.views_this_month)
      .slice(0, SHELF_SIZE)
      .map((i) => i.id),
    teacherPicks: firstSeen(assigned.map((a) => a.item).filter((id) => known.has(id))).slice(0, SHELF_SIZE),
    continue: unfinished.slice(0, CONTINUE_SIZE).map((c) => ({ id: c.item, progress: Math.min(1, Number(c.completion_percentage) / 100 || 0), thumb: booksById.get(c.item)?.cover ?? null, position: c.last_position })),
    completed: finished.slice(0, COMPLETED_SIZE).map((f) => ({ id: f.item, on: finishedOn(f.finished_at), thumb: booksById.get(f.item)?.cover ?? null })),
    myLibrary: [
      { title: 'My Books', meta: `${plural(shelf.saved, 'book')} saved`, icon: iconArt('library', 'blue') },
      { title: 'Bookmarks', meta: plural(shelf.bookmarks, 'bookmark'), icon: iconArt('bookmarkOn', 'amber') },
      { title: 'Notes & Highlights', meta: plural(shelf.notes, 'note'), icon: iconArt('notes', 'green') },
      { title: 'Recently Viewed', meta: plural(shelf.recently_viewed, 'item'), icon: iconArt('clock', 'slate') },
    ],
    filters: {
      types: typeCounts(books),
      languages: firstSeen(books.map((b) => b.language)),
      publishers: firstSeen(books.map((b) => b.publisher)),
    },
  };
}
