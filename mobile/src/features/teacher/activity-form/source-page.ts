/**
 * What an activity is on, where its type names one: the book of a book report, with its chapter and pages, or the video
 * of a video-based activity, with the minutes to watch. An activity on nothing can't be published.
 */
import { type ActivitySource, partWords } from '@/features/learner/activity/activity-page';
import type { StaffActivity } from '@/features/teacher/activities/activity-form';

import type { ApiChoices, FormInput } from './form-live';
import { type Criterion, type Draft, type FormLists, freshId, labelOf, whole } from './form-page';

export type Approach = ApiChoices['reading_approaches'][number];
export type ApproachKey = Approach['key'];
export type SourceKind = ActivitySource['kind'];
type Reading = NonNullable<FormInput['reading']>;
type Video = NonNullable<FormInput['video']>;

/** What a learner reads as a book; the rest of the library is watched, answered or handed out. */
const READ: readonly string[] = ['textbook', 'pdf', 'document', 'notes'];
const MOST_PAGES = 100_000;
const MOST_MINUTES = 1000;
/** The longest reason for reading the server keeps. */
const MOST_PURPOSE = 1000;

export const isBook = (kind: string): boolean => READ.includes(kind);
export const isVideo = (kind: string): boolean => kind === 'video';

export function sourceKind(type: string): SourceKind | null {
  if (type === 'book_report') return 'book';
  return type === 'video' ? 'video' : null;
}

export interface Span {
  readonly from: number;
  readonly to: number;
}

const SPAN = /^(?:pages?|pp?\.?|minutes?)?\s*(\d+)(?:\s*(?:to|-|–|—)\s*(\d+))?$/i;

/** "112 to 124" as numbers: null while the box is empty, 'wrong' where it can't be read. */
export function spanOf(text: string): Span | null | 'wrong' {
  if (!text.trim()) return null;
  const read = SPAN.exec(text.trim());
  if (!read) return 'wrong';
  const from = Number(read[1]);
  const to = read[2] === undefined ? from : Number(read[2]);
  return to < from ? 'wrong' : { from, to };
}

function pagesOf(draft: Draft): Span | null | 'wrong' {
  const span = spanOf(draft.source.span);
  return span === null || span === 'wrong' || (span.from >= 1 && span.to <= MOST_PAGES) ? span : 'wrong';
}

/** A video's minutes run from one to a later one: "12" alone says neither where to stop nor where to start. */
function minutesOf(draft: Draft): Span | null | 'wrong' {
  const span = spanOf(draft.source.span);
  return span === null || span === 'wrong' || (span.to > span.from && span.to <= MOST_MINUTES) ? span : 'wrong';
}

export function sourceProblems(draft: Draft): string[] {
  const { source } = draft;
  const kind = sourceKind(draft.type);
  if (kind === 'book') {
    const pages = pagesOf(draft);
    return [
      ...(source.item ? [] : ['Choose the book learners read.']),
      ...(pages === 'wrong' ? ['Write the pages from the first to the last, such as 112 to 124.'] : []),
      ...(pages === null && !source.chapter.trim() ? ['Give the chapter or the pages to read.'] : []),
    ];
  }
  if (kind === 'video') {
    return [...(source.item ? [] : ['Choose the video learners watch.']), ...(minutesOf(draft) === 'wrong' ? ['Write the minutes from the first to the last, such as 4 to 12.'] : [])];
  }
  return [];
}

/** How a book is read: a textbook as a chapter, anything else to learn from. */
export const approachFor = (kind: string): ApproachKey => (kind === 'textbook' ? 'textbook' : 'information');

/** The way the draft's book is read. A book no longer on the list keeps the way it was stored with. */
export function approachOf(draft: Draft, choices: ApiChoices | null, before: StaffActivity | null): Approach | null {
  if (sourceKind(draft.type) !== 'book' || !draft.source.item) return null;
  const book = choices?.resources.find((r) => r.id === draft.source.item);
  const key = book ? approachFor(book.kind) : (before?.reading?.approach ?? 'information');
  return choices?.reading_approaches.find((a) => a.key === key) ?? null;
}

/** What a save sends of the book; nothing until it is whole, so the server keeps what it has. */
export function readingOf(draft: Draft, approach: ApproachKey): Reading | undefined {
  if (sourceKind(draft.type) !== 'book' || sourceProblems(draft).length > 0) return undefined;
  const pages = pagesOf(draft) as Span | null;
  const purpose = (draft.situation.trim() || draft.title.trim()).slice(0, MOST_PURPOSE);
  return { item_id: draft.source.item, chapter: draft.source.chapter.trim(), from_page: pages?.from ?? null, to_page: pages?.to ?? null, purpose, approach };
}

export function videoOf(draft: Draft): Video | undefined {
  if (sourceKind(draft.type) !== 'video' || sourceProblems(draft).length > 0) return undefined;
  const minutes = minutesOf(draft) as Span | null;
  return { item_id: draft.source.item, from_minute: minutes?.from ?? null, to_minute: minutes?.to ?? null };
}

/** A report with nothing written yet, given the parts and criteria Maple proposes for its way of reading. The teacher may change every one. */
export function withReport(draft: Draft, approach: Approach): Draft {
  const blank = draft.tasks.every((t) => !t.text.trim());
  const tasks = blank ? approach.tasks.map((text, i) => ({ id: `t${i + 1}`, text, outcome: '', resource: '', prompt: '' })) : draft.tasks;
  const outcome = draft.outcomes.length === 1 ? draft.outcomes[0] : '';
  const criteria =
    draft.criteria.length > 0
      ? draft.criteria
      : approach.criteria.reduce<readonly Criterion[]>((made, c) => {
          const levels = { further: c.descriptors.further_practice, developing: c.descriptors.developing, demonstrating: c.descriptors.demonstrating };
          return [...made, { id: freshId(made, 'c'), name: c.name, marks: String(c.max_marks), outcome: c.aspect === 'understanding' ? outcome : '', look: c.evidence, levels, part: '', aspect: c.aspect }];
        }, []);
  return { ...draft, tasks, criteria, evidence: draft.evidence.length > 0 ? draft.evidence : ['written_report'] };
}

/** A report on one outcome shows it by its understanding; with several, the teacher says which line shows which. */
export function tiedToOutcome(draft: Draft): Draft {
  if (sourceKind(draft.type) !== 'book' || draft.outcomes.length !== 1 || draft.criteria.some((c) => c.outcome)) return draft;
  return { ...draft, criteria: draft.criteria.map((c) => (c.aspect === 'understanding' ? { ...c, outcome: draft.outcomes[0] } : c)) };
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** What a report's criterion scores: what it was written for, or what its name says. */
export const aspectOf = (c: Criterion, approach: Approach | null): NonNullable<Criterion['aspect']> => c.aspect || (approach?.criteria.find((a) => same(a.name, c.name))?.aspect ?? '');

/** The criteria a report still needs, each marked on its own. */
export function missingLines(draft: Draft, approach: Approach | null): string[] {
  if (!approach) return [];
  const scored = draft.criteria.filter((c) => c.name.trim() && whole(c.marks, 1, 100) !== null).map((c) => aspectOf(c, approach));
  return approach.criteria.filter((a) => !scored.includes(a.aspect)).map((a) => `Add a criterion called “${a.name}”. A book report is marked on it by itself.`);
}

/** The book or video as the learner's page names it, for the preview; nothing opens from there. */
export function sourceShown(draft: Draft, lists: Pick<FormLists, 'books' | 'videos'>): ActivitySource | null {
  const kind = sourceKind(draft.type);
  if (!kind || !draft.source.item) return null;
  const read = kind === 'book' ? pagesOf(draft) : minutesOf(draft);
  const span = read === 'wrong' ? null : read;
  const part = partWords(kind, kind === 'book' ? draft.source.chapter : '', span?.from ?? null, span?.to ?? null);
  return { kind, part, resource: { title: labelOf(kind === 'book' ? lists.books : lists.videos, draft.source.item), href: '' } };
}
