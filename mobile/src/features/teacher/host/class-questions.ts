/** What the teacher writes for a live class, checked before it is sent, and which question the Pulse Quiz card shows. */
import type { ClassQuestion, ClassQuestionInput } from './class-questions-api';

export const MAX_CLASS_QUESTIONS = 12;
export const MAX_QUESTION = 300;
export const MAX_OPTION = 120;
export const MAX_SHARED = 4;
export const LETTERS = ['A', 'B', 'C', 'D'] as const;
const FEWEST_OPTIONS = 2;

export type QuestionKind = ClassQuestion['kind'];

export const KIND_CHOICES: readonly { value: QuestionKind; label: string; hint: string }[] = [
  { value: 'vote', label: 'Vote', hint: 'Learners choose for themselves. Nobody sees the totals until you close it.' },
  { value: 'compare', label: 'Compare Solutions', hint: 'Learners each solve it first. Then you show up to four solutions, without names.' },
  { value: 'exit', label: 'End Task', hint: 'A short question to finish on. It stays open for a day, and only you read the answers.' },
];

export interface QuestionDraft {
  kind: QuestionKind;
  question: string;
  options: readonly string[];
  /** The right option, or none for a vote that asks an opinion. */
  correct: number | null;
}

export const emptyDraft = (kind: QuestionKind = 'vote'): QuestionDraft => ({ kind, question: '', options: ['', '', '', ''], correct: null });

/** What to send, or what is still missing. Empty options are left out, and the right one keeps its place. */
export function inputFrom(d: QuestionDraft): ClassQuestionInput | string {
  const question = d.question.trim();
  if (!question) return 'Write the question.';
  if (d.kind !== 'vote') return { kind: d.kind, question };
  const written = d.options.map((words, place) => ({ words: words.trim(), place })).filter((o) => o.words);
  if (written.length < FEWEST_OPTIONS) return 'Write at least two options.';
  if (new Set(written.map((o) => o.words)).size < written.length) return 'Two options are the same.';
  const correct = written.findIndex((o) => o.place === d.correct);
  if (d.correct !== null && correct < 0) return 'The option marked as right is empty.';
  return { kind: 'vote', question, options: written.map((o) => o.words), ...(correct >= 0 ? { correct } : {}) };
}

/**
 * The question the card shows: the one the class has, else the one it has just had (`held`, until the teacher moves on),
 * else the next to ask, else the last asked. End tasks stay in the sheet.
 */
export function onTheCard(questions: readonly ClassQuestion[], held: number | null = null): ClassQuestion | null {
  const asked = questions.filter((q) => q.kind !== 'exit');
  return asked.find((q) => q.state === 'open') ?? asked.find((q) => q.id === held) ?? asked.find((q) => q.state === 'draft') ?? asked.at(-1) ?? null;
}

export const votesLine = (votes: number): string => (votes === 1 ? '1 vote' : `${votes} votes`);

export const answeredLine = (q: ClassQuestion, learners: number): string => `${q.answered} of ${learners} answered`;
