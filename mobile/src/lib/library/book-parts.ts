import type { components } from '@/lib/api/schema';

/**
 * Maple's own books (docs/curriculum-ncdc.md, N6b): a learner's book or teacher's guide for all of Maple is submitted
 * with the parts its author confirms each chapter holds, in Maple's words from NCDC's Textbook Specification.
 */
export type BookPart = components['schemas']['LibraryBookPart'];

export interface PartChoice {
  key: BookPart;
  label: string;
  /** How the part reads in a sentence naming what is still unconfirmed. */
  words: string;
}

const LEARNERS_BOOK = 'textbook';
const TEACHERS_GUIDE = 'teacher_guide';

/** What every learner's book chapter holds. */
export const CHAPTER_PARTS: readonly PartChoice[] = [
  { key: 'key_words', label: 'Key words', words: 'key words' },
  { key: 'competency_outcomes', label: 'Competency and outcomes', words: 'competency and outcomes' },
  { key: 'introduction', label: 'Introduction', words: 'introduction' },
  { key: 'activities', label: 'Activities', words: 'activities' },
  { key: 'exercises', label: 'Exercises', words: 'exercises' },
  { key: 'self_assessment', label: 'Self-assessment', words: 'self-assessment' },
  { key: 'practical_work', label: 'Practical, project or home work', words: 'practical, project or home work' },
  { key: 'integration', label: 'Activity of Integration', words: 'Activity of Integration' },
  { key: 'summary', label: 'Summary', words: 'summary' },
];

/** What a whole learner's book adds, confirmed on the chapter that carries it. */
export const WHOLE_BOOK_PARTS: readonly PartChoice[] = [
  { key: 'front_matter', label: 'Front matter', words: 'front matter' },
  { key: 'glossary', label: 'Glossary (3 pages at most)', words: 'glossary' },
  { key: 'index', label: 'Index', words: 'index' },
  { key: 'references', label: 'References', words: 'references' },
];

/** What every teacher's guide chapter holds. */
export const GUIDE_PARTS: readonly PartChoice[] = [
  { key: 'background', label: 'Background', words: 'background' },
  { key: 'outcomes', label: 'Learning outcomes', words: 'learning outcomes' },
  { key: 'preparation', label: 'Preparation', words: 'preparation' },
  { key: 'new_terms', label: 'New terms', words: 'new terms' },
  { key: 'methods', label: 'Methods', words: 'methods' },
  { key: 'materials', label: 'Materials', words: 'materials' },
  { key: 'time', label: 'Time', words: 'time' },
  { key: 'procedure', label: 'Procedure', words: 'procedure' },
  { key: 'assessment', label: 'Assessment', words: 'assessment' },
  { key: 'follow_up', label: 'Follow-up', words: 'follow-up' },
  { key: 'references', label: 'References', words: 'references' },
  { key: 'differentiation', label: 'Large classes, high and low achievers', words: 'help for large classes and for high and low achievers' },
  { key: 'answers', label: 'Answers', words: 'answers' },
];

/** A learner's book or teacher's guide for all of Maple; a school's own books keep their one review. */
export function needsParts(scope: string, type: string): boolean {
  return scope === 'global' && (type === LEARNERS_BOOK || type === TEACHERS_GUIDE);
}

export function isGuide(type: string): boolean {
  return type === TEACHERS_GUIDE;
}

/** The parts a chapter of this type must confirm, and those a whole book may add. */
export function partsFor(type: string): { required: readonly PartChoice[]; optional: readonly PartChoice[] } {
  return isGuide(type) ? { required: GUIDE_PARTS, optional: [] } : { required: CHAPTER_PARTS, optional: WHOLE_BOOK_PARTS };
}

export function togglePart(parts: readonly BookPart[], key: BookPart): BookPart[] {
  return parts.includes(key) ? parts.filter((p) => p !== key) : [...parts, key];
}

function inWords(words: readonly string[]): string {
  if (words.length <= 1) return words.join('');
  return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}

/** Names the parts still unconfirmed, or null when the chapter may be submitted. */
export function partsProblem(scope: string, type: string, parts: readonly BookPart[]): string | null {
  if (!needsParts(scope, type)) return null;
  const missing = partsFor(type).required.filter((p) => !parts.includes(p.key));
  if (missing.length === 0) return null;
  const what = isGuide(type) ? 'teacher’s guide chapter' : 'learner’s book chapter';
  return `Confirm the ${what} holds its ${inWords(missing.map((p) => p.words))} before submitting it.`;
}

export function partsProgress(type: string, parts: readonly BookPart[]): { done: number; of: number } {
  const { required } = partsFor(type);
  return { done: required.filter((p) => parts.includes(p.key)).length, of: required.length };
}

/** The body fields for a chapter's parts, in the book's order and only those its type holds. */
export function partsInput(scope: string, type: string, parts: readonly BookPart[], companion: string | null): { parts?: BookPart[]; companion_book?: string | null } {
  if (!needsParts(scope, type)) return {};
  const { required, optional } = partsFor(type);
  const ordered = [...required, ...optional].map((p) => p.key).filter((k) => parts.includes(k));
  return isGuide(type) ? { parts: ordered, companion_book: companion } : { parts: ordered };
}
