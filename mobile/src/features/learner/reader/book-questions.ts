/**
 * Questions a class's teacher asks about pages of a book: when each opens for the reader, and the questions as their
 * teacher edits them, with pages written "12" or "12-14". The Go API holds the same rules
 * (internal/library/questions.go); checking here says what is missing before anything is sent.
 */
import type { components } from '@/lib/api/schema';

export type ReaderQuestion = components['schemas']['ReaderQuestion'];
export type BookQuestions = components['schemas']['BookQuestions'];
export type BookQuestion = components['schemas']['BookQuestion'];
export type BookQuestionsInput = components['schemas']['BookQuestionsInput'];

export const MAX_BOOK_QUESTIONS = 40;
export const MAX_QUESTION = 300;
export const MAX_QUOTE = 300;
export const MAX_NOTE = 1000;
export const MAX_ANSWER = 1000;

export const pagesLabel = (from: number, to: number): string => (from === to ? `Page ${from}` : `Pages ${from}–${to}`);

/** Whether turning from one page to another finishes a question's pages: reaching the last one, or reading past it. */
export function reached(q: ReaderQuestion, before: number, now: number): boolean {
  return now === q.to_page || (before >= q.from_page && before <= q.to_page && now > q.to_page);
}

/** The line that stands over the pages while no question is open. */
export function stripLine(questions: readonly ReaderQuestion[], page: number): string {
  const answered = questions.filter((q) => q.answer).length;
  const count = questions.length;
  if (answered === count) return 'You have answered every question in this book.';
  const next = questions.find((q) => !q.answer && !q.skipped && q.to_page > page);
  if (answered > 0 || !next) return `${answered} of ${count} ${count === 1 ? 'question' : 'questions'} answered.`;
  return count === 1
    ? `Your teacher asks 1 question in this book. It comes at page ${next.to_page}.`
    : `Your teacher asks ${count} questions in this book. The next comes at page ${next.to_page}.`;
}

/** "12" or "12-14" as a first and last page, or null when it is neither. */
export function pagesOf(words: string): { from: number; to: number } | null {
  const parts = /^(\d{1,5})(?:\s*[-–]\s*(\d{1,5}))?$/.exec(words.trim());
  if (!parts) return null;
  const from = Number(parts[1]);
  const to = Number(parts[2] ?? parts[1]);
  return from >= 1 && to >= from ? { from, to } : null;
}

export interface BookQuestionDraft {
  key: string;
  /** None is a new question. */
  id?: number;
  pages: string;
  quote: string;
  question: string;
  note: string;
  /** Learners have answered it, so its words stay. */
  held: boolean;
  /** The book has a newer file, so its pages need checking before learners are asked again. */
  toCheck: boolean;
  checked: boolean;
  left: number;
  answers: BookQuestion['answers'];
}

let made = 0;
export const newDraft = (page: number): BookQuestionDraft => ({
  key: `new-${(made += 1)}`, pages: String(page), quote: '', question: '', note: '', held: false, toCheck: false, checked: false, left: 0, answers: [],
});

export const draftsFrom = (questions: readonly BookQuestion[]): BookQuestionDraft[] =>
  questions.map((q) => ({
    key: `kept-${q.id}`,
    id: q.id,
    pages: q.from_page === q.to_page ? String(q.from_page) : `${q.from_page}-${q.to_page}`,
    quote: q.quote,
    question: q.question,
    note: q.note,
    held: q.answers.length > 0,
    toCheck: q.to_check,
    checked: false,
    left: q.left,
    answers: q.answers,
  }));

/** Why these can't be saved yet, or null. */
export function problemWith(drafts: readonly BookQuestionDraft[], bookPages: number): string | null {
  if (drafts.some((d) => !d.question.trim())) return 'Write each question.';
  const places = drafts.map((d) => pagesOf(d.pages));
  if (places.includes(null)) return 'Write the pages of each question, such as 12 or 12-14.';
  if (bookPages > 0 && places.some((p) => (p?.to ?? 0) > bookPages)) return `This book has ${bookPages} pages. Put each question inside it.`;
  return null;
}

export function inputFrom(edition: string, drafts: readonly BookQuestionDraft[]): BookQuestionsInput {
  return {
    edition,
    questions: drafts.map((d) => {
      const at = pagesOf(d.pages) ?? { from: 1, to: 1 };
      return { ...(d.id === undefined ? {} : { id: d.id }), from_page: at.from, to_page: at.to, quote: d.quote.trim(), question: d.question.trim(), note: d.note.trim(), checked: d.checked };
    }),
  };
}
