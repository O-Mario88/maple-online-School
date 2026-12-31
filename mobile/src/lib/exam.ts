/** Rules for the exam simulator: the countdown clock, each question's navigator state, the auto-marked tally and identifiers per learning domain. */
import { type Identifier, identifierFor } from './cbc';

export type QuestionState = 'answered' | 'current' | 'flagged' | 'unanswered';

/** An answer: the option chosen, counted from 0, or what was written. */
export type Answer = number | string;
export type Answers = Readonly<Record<number, Answer>>;

/** Whether the question has an answer; words that are only spaces are none. */
export const isAnswered = (answer: Answer | undefined): boolean => (typeof answer === 'string' ? answer.trim() !== '' : answer != null);

export interface AnswerSheet {
  current: number;
  answers: Answers;
  flagged: readonly number[];
}

export interface Tally {
  correct: number;
  incorrect: number;
  unanswered: number;
  answered: number;
}

const two = (n: number) => String(n).padStart(2, '0');

/** The exam countdown as HH:MM:SS, never below zero. */
export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${two(Math.floor(s / 3600))}:${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}`;
}

/** A video position as M:SS. */
export function formatPlayback(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${two(s % 60)}`;
}

/** How the navigator draws a question: the open one first, then flags, then answers. */
export function questionState(n: number, sheet: AnswerSheet): QuestionState {
  if (n === sheet.current) return 'current';
  if (sheet.flagged.includes(n)) return 'flagged';
  return isAnswered(sheet.answers[n]) ? 'answered' : 'unanswered';
}

/** Auto-marks the objective answers against the key; written answers count as answered and are neither right nor wrong. */
export function tally(key: readonly { n: number; answer: number }[], answers: Answers): Tally {
  const answered = key.filter((q) => isAnswered(answers[q.n]));
  const chosen = answered.filter((q) => typeof answers[q.n] === 'number');
  const correct = chosen.filter((q) => answers[q.n] === q.answer).length;
  return { correct, incorrect: chosen.length - correct, unanswered: key.length - answered.length, answered: answered.length };
}

/** An identifier (1–3) for each learning domain, from the share of its answered questions that are right. */
export function domainIdentifiers(
  key: readonly { n: number; answer: number; domain: 'knowledge' | 'skills' }[],
  answers: Answers,
): Record<'knowledge' | 'skills', Identifier | null> {
  const of = (d: 'knowledge' | 'skills') => {
    const answered = key.filter((q) => q.domain === d && typeof answers[q.n] === 'number');
    if (answered.length === 0) return null;
    return identifierFor(answered.filter((q) => answers[q.n] === q.answer).length, answered.length);
  };
  return { knowledge: of('knowledge'), skills: of('skills') };
}
