/**
 * The design build's sample books as the library API gives a book (docs/library-reader.md), so the one reader
 * opens them as it opens a real book: the item, the sample learner's place in it and, for a book to read, its
 * pages as a PDF made from the sample's own text (a title page, then each chapter: its written pages, or its
 * summary where the sample has none), whose outline is the book's units and chapters. A video or audiobook has
 * no pages and nothing to open. Only design builds use this; it holds no fixtures of its own.
 */
import { pictureAddress } from '@/components/picture';
import type { components } from '@/lib/api/schema';
import type { LibraryItem } from '@/lib/library/library';
import { pdfDataAddress, type TextBook, type TextParagraph, textPdf } from '@/lib/pdf/text-pdf';
import type { MockData } from '@/mock';
import type { Block } from '@/mock/book-reader';

import type { ReaderData, ResourceKind } from './catalog';
import { readerFor } from './readerFor';

type Progress = components['schemas']['LibraryProgress'];

export interface SampleBook {
  item: LibraryItem;
  progress: Progress;
}

/** When the sample books were put on the shelf. */
const SHELVED = '2026-11-20T08:00:00Z';
const SEP = ' · ';
/** "Unit 1: " or "Chapter 1: " before a title: the reader numbers its contents itself. */
const NUMBERED = /^(Unit|Chapter) \d+: /;

const CONTENT_TYPE: Readonly<Record<ResourceKind, string>> = {
  book: 'textbook',
  video: 'video',
  audio: 'other',
  paper: 'mock_exam',
  guide: 'teacher_guide',
  cards: 'revision',
  article: 'notes',
};

/** Kinds with no pages to read. */
const UNREAD: readonly ResourceKind[] = ['video', 'audio'];

const books = new Map<string, SampleBook>();

/** Whether an id is one of the sample shelf's books. */
export function isSampleBook(mock: MockData, id: string): boolean {
  return id === mock.bookReader.book.id || mock.learner.libraryHub.books.some((b) => b.id === id);
}

/** A sample book as the API's item and the sample learner's progress, or null for anything else. */
export function sampleBook(mock: MockData, id: string): SampleBook | null {
  const made = books.get(id);
  if (made) return made;
  const r = isSampleBook(mock, id) ? readerFor(mock, id) : null;
  if (!r) return null;
  const pdf = UNREAD.includes(r.book.kind) ? null : textPdf(sampleDocument(r));
  const book = { item: itemOf(r, pdf ? pdfDataAddress(pdf.bytes) : null), progress: progressOf(r, pdf?.sectionStarts ?? []) };
  books.set(id, book);
  return book;
}

/** The other sample books in a book's subject, as list items (their files are made when one is opened). */
export function sampleShelf(mock: MockData, id: string): LibraryItem[] {
  const subject = readerFor(mock, id)?.book.subject;
  return mock.learner.libraryHub.books
    .filter((b) => b.id !== id && b.subject === subject)
    .map((b) => readerFor(mock, b.id))
    .filter((r): r is ReaderData => r !== null)
    .map((r) => itemOf(r, null));
}

/** The book's pages: a title page, then a section for each chapter. */
export function sampleDocument(r: ReaderData): TextBook {
  const b = r.book;
  const chapters = r.units.flatMap((u) => u.chapters);
  const front: TextParagraph[] = [
    { text: b.title, style: 'title' },
    { text: [b.subject, b.level].join(SEP), style: 'meta' },
    { text: [b.format, b.stats.uploader].join(SEP), style: 'meta' },
    { text: b.about, style: 'body' },
  ];
  const sections = [{ paragraphs: front }, ...chapters.map((c, i) => ({ paragraphs: chapterText(r, c, chapters[i + 1]?.start ?? Infinity) }))];
  let n = 0;
  const outline = r.units.map((u) => {
    const children = u.chapters.map((c) => ({ title: c.title.replace(NUMBERED, ''), section: (n += 1) }));
    return { title: u.title.replace(NUMBERED, ''), section: children[0]?.section ?? 1, children };
  });
  return { title: b.title, sections, outline };
}

/** A chapter's written pages, in order, or its title and summary where the sample has none. */
function chapterText(r: ReaderData, c: ReaderData['units'][number]['chapters'][number], end: number): TextParagraph[] {
  const pages = Object.keys(r.spreads)
    .map(Number)
    .filter((p) => p >= c.start && p < end)
    .sort((a, b) => a - b);
  const blocks = pages.flatMap((p) => [...r.spreads[p].left, ...r.spreads[p].right]);
  if (!blocks.length) return [{ text: c.title, style: 'title' }, { text: c.summary, style: 'body' }];
  const text = blocks.flatMap(paragraphsOf);
  return blocks.some((bl) => bl.kind === 'title') ? text : [{ text: c.title, style: 'title' }, ...text];
}

function paragraphsOf(b: Block): TextParagraph[] {
  switch (b.kind) {
    case 'tag':
      return [{ text: b.text, style: 'meta' }];
    case 'figure':
    case 'media':
      return [{ text: b.caption, style: 'meta' }];
    case 'title':
      return [{ text: b.text, style: 'title' }];
    case 'heading':
      return [{ text: b.text, style: 'heading' }];
    case 'para':
      return [{ text: b.text, style: 'body' }];
    case 'idea':
      return [
        { text: b.title, style: 'heading' },
        { text: b.text, style: 'body' },
      ];
    case 'bullets':
    case 'uses':
      // Each item's text carries its own joining words or dash.
      return b.items.map((i) => ({ text: `• ${i.bold ?? ''}${i.text}`, style: 'body' }));
    default:
      return [];
  }
}

/** "P6" for Primary 6 and "S1" for Senior 1, as the API names a class level. */
function shortLevel(level: string): string {
  const m = /^(Primary|Senior) (\d)$/.exec(level);
  return m ? `${m[1][0]}${m[2]}` : level;
}

function itemOf(r: ReaderData, file: string | null): LibraryItem {
  const b = r.book;
  return {
    id: b.id,
    title: b.title,
    description: b.about,
    content_type: CONTENT_TYPE[b.kind],
    owner_type: 'platform_admin',
    visibility_scope: 'global',
    publication_status: 'published',
    moderation_status: 'approved',
    rejection_reason: '',
    file_url: file,
    external_url: '',
    duration_seconds: null,
    language: 'en',
    is_featured: false,
    created_at: SHELVED,
    updated_at: SHELVED,
    published_at: SHELVED,
    class_level: null,
    owner_institution: null,
    subject: null,
    topic: null,
    uploaded_by: 0,
    uploader_name: b.stats.uploader,
    subject_name: b.subject,
    topic_name: '',
    class_level_name: shortLevel(b.level),
    cover: pictureAddress(b.cover),
    supplementary_topic: '',
    curriculum_version: '',
    outcomes: [],
    review_status: 'published',
    approved: false,
    review: null,
    parts: [],
    companion_book: null,
    review_stage: null,
    stage_reviews: [], views: 0, views_this_month: 0, likes: 0, comments: 0, rating: null, saved: false,
  };
}

/** The sample learner's place: the first page of the chapter holding the page they reached, and how much they read. */
function progressOf(r: ReaderData, starts: readonly number[]): Progress {
  const chapters = r.units.flatMap((u) => u.chapters);
  const at = chapters.reduce((found, c, i) => (c.start <= r.saved.lastPage ? i : found), -1);
  const completion = Math.round((r.saved.read.length / Math.max(1, r.book.pages)) * 100);
  return {
    view_count: 1,
    active_time_seconds: 0,
    completion_percentage: completion.toFixed(2),
    last_position: at >= 0 && starts.length ? starts[at + 1] : 0,
    is_completed: completion >= 100,
    status: completion >= 100 ? 'completed' : completion > 0 ? 'in_progress' : 'not_started',
    first_accessed: SHELVED,
    last_accessed: SHELVED,
    completed_at: null,
    completion_basis: completion >= 100 ? 'pages' : '',
    pages_read: r.saved.read.length,
    pages: r.book.pages,
  };
}
