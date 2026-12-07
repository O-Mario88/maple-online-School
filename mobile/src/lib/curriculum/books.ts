/**
 * Maple's book plans (docs/curriculum-ncdc.md, N6a): each class and subject's learner's book and teacher's guide, a
 * chapter per topic in planner order, sized by its share of the periods. Lower Secondary learner's books take their
 * length from NCDC's Textbook Specification; other books start at Maple's default, and a platform admin can set any.
 */
import type { BadgeTone } from '@/components/ui';
import type { components } from '@/lib/api/schema';

import { dueLabel, MAX_BRIEF, type ContentGap } from './content';
import { CHAPTER_PARTS, GUIDE_PARTS } from '@/lib/library/book-parts';

export type BookPlanSummary = components['schemas']['BookPlanSummary'];
export type BookPlanSubject = BookPlanSummary['subjects'][number];
export type BookSummary = BookPlanSubject['books'][number];
export type BookPlan = components['schemas']['BookPlan'];
export type BookChapter = components['schemas']['BookChapter'];
export type ChapterInBook = BookChapter['books'][number];
export type BookKind = components['schemas']['BookKind'];
export type BookPagesFrom = components['schemas']['BookPagesFrom'];
export type ChapterStatus = components['schemas']['BookChapterStatus'];

export const MIN_BOOK_PAGES = 16;
export const MAX_BOOK_PAGES = 800;

export const BOOK_LABELS: Record<BookKind, string> = {
  learners_book: 'Learner’s Book',
  teachers_guide: 'Teacher’s Guide',
};

const PAGES_FROM_LABELS: Record<BookPagesFrom, string> = {
  specification: 'NCDC specification',
  default: 'Maple default',
  set: 'Set by Maple',
};

export function pagesFromLabel(from: BookPagesFrom): string {
  return PAGES_FROM_LABELS[from];
}

export const CHAPTER_STATUS_LABELS: Record<ChapterStatus, string> = {
  not_started: 'Not started',
  assigned: 'Assigned',
  draft: 'Draft',
  in_review: 'In review',
  changes_requested: 'Changes requested',
  needs_update: 'Needs update',
  approved: 'Approved',
};

export function chapterTone(status: ChapterStatus): BadgeTone {
  switch (status) {
    case 'approved':
      return 'good';
    case 'in_review':
      return 'info';
    case 'changes_requested':
    case 'needs_update':
      return 'warning';
    case 'assigned':
    case 'draft':
      return 'accent';
    default:
      return 'neutral';
  }
}

function plural(n: number, one: string): string {
  return `${n} ${n === 1 ? one : `${one}s`}`;
}

/** A book's line: its pages, chapters, and how many are approved or being written. */
export function bookLine(book: BookSummary): string {
  const parts = [`${book.pages} pages`, plural(book.chapters, 'chapter')];
  if (book.approved) parts.push(`${book.approved} approved`);
  if (book.in_progress) parts.push(`${book.in_progress} in progress`);
  return parts.join(' · ');
}

/** A chapter's line in one book: its pages, term and periods, and who is writing it. */
export function chapterDetail(chapter: BookChapter, place: ChapterInBook): string {
  const parts = [`${place.pages} pages`];
  if (chapter.term) parts.push(`Term ${chapter.term}`);
  if (chapter.periods) parts.push(plural(chapter.periods, 'period'));
  if (place.task) {
    parts.push(place.task.assignee.name);
    if (place.task.due_on) parts.push(dueLabel(place.task.due_on));
  }
  return parts.join(' · ');
}

/** A chapter not started, as the gap the assign form asks a teacher to fill, with all the topic's outcomes. */
export function chapterGap(chapter: BookChapter): ContentGap {
  return {
    topic_id: chapter.topic.id,
    topic_name: chapter.topic.name,
    kind: 'books',
    status: 'missing',
    outcomes: chapter.outcomes,
    assignable: true,
    task: null,
  };
}

/** What stops a book's length being saved; an empty field goes back to the specification's or Maple's default. */
export function pagesProblem(text: string): string | null {
  const t = text.trim();
  if (!t) return null;
  const n = Number(t);
  return /^\d+$/.test(t) && n >= MIN_BOOK_PAGES && n <= MAX_BOOK_PAGES ? null : 'A book has 16 to 800 pages.';
}

/** A chapter task's brief to start from: where the chapter sits, its size and what the topic asks of it. */
export function chapterBrief(className: string, subjectName: string, chapter: BookChapter, place: ChapterInBook): string {
  const parts = [`Chapter ${chapter.number} of the ${className} ${subjectName} ${BOOK_LABELS[place.book]}, about ${place.pages} pages.`];
  const when = [chapter.term ? `Term ${chapter.term}` : '', chapter.periods ? plural(chapter.periods, 'period') : ''].filter(Boolean);
  if (when.length) parts.push(`${when.join(', ')}.`);
  if (chapter.competency) parts.push(`Competency: ${chapter.competency.replace(/\.$/, '')}.`);
  if (chapter.subtopics.length) parts.push(`Subtopics: ${chapter.subtopics.join('; ')}.`);
  const codes = chapter.outcomes.map((o) => o.code).filter(Boolean);
  if (codes.length) parts.push(`Cover outcomes ${codes.length > 1 ? `${codes.slice(0, -1).join(', ')} and ${codes[codes.length - 1]}` : codes[0]}.`);
  // The parts its author confirms when submitting it (N6b).
  const held = place.book === 'teachers_guide' ? GUIDE_PARTS : CHAPTER_PARTS;
  parts.push(`It holds: ${held.map((p) => p.words).join('; ')}.`);
  const brief = parts.join(' ');
  return brief.length > MAX_BRIEF ? `${brief.slice(0, MAX_BRIEF - 1)}…` : brief;
}
