/** A learner's set past paper as its teacher marks it: what each line was given, what is left, and what the page says. */
import type { components } from '@/lib/api/schema';

export type PaperSheet = components['schemas']['SetPaperSheet'];
export type PaperAnswer = PaperSheet['answers'][number];
/** The marks given line by line; null where the teacher has given a line none yet, not even 0. */
export type Awards = readonly (number | null)[];

export const isBlank = (a: PaperAnswer): boolean => a.answer.trim() === '';
export const isMarked = (a: PaperAnswer): boolean => a.awards !== null;
const waits = (a: PaperAnswer): boolean => !isBlank(a) && !isMarked(a);

export const openingAwards = (a: PaperAnswer): Awards => a.awards ?? a.guide.map(() => null);

/** One mark more or less on a line. A line with no mark yet starts at 1, or at 0. */
export function moved(awards: Awards, a: PaperAnswer, line: number, by: 1 | -1): Awards {
  const was = awards[line];
  const to = was === null ? (by > 0 ? 1 : 0) : was + by;
  return awards.map((m, i) => (i === line ? Math.max(0, Math.min(a.guide[line].marks, to)) : m));
}

export const isWhole = (awards: Awards): awards is readonly number[] => awards.every((m) => m !== null);
export const awardSays = (m: number | null, of: number): string => `${m ?? '–'} / ${of}`;

/** The answer the page opens on: the first still to be marked, or the first written one. */
export const firstAnswer = (s: PaperSheet): number | null => (s.answers.find(waits) ?? s.answers.find((a) => !isBlank(a)) ?? s.answers[0])?.n ?? null;

/** The next answer still to be marked after this one, coming round to those before it; null when there is none. */
export function nextAnswer(s: PaperSheet, n: number): number | null {
  const at = s.answers.findIndex((a) => a.n === n);
  return [...s.answers.slice(at + 1), ...s.answers.slice(0, Math.max(at, 0))].find(waits)?.n ?? null;
}

const several = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

export const toMarkSays = (s: PaperSheet): string => (s.to_mark > 0 ? `${several(s.to_mark, 'answer')} to mark` : 'Every answer marked');
export const scoreOf = (s: PaperSheet): number => s.maple_marks + s.teacher_marks;

/** "52 marked by Maple, 19 by you. 12 marks are still to give." */
export function sharesSay(s: PaperSheet): string {
  const left = s.left_marks > 0 ? ` ${several(s.left_marks, 'mark')} ${s.left_marks === 1 ? 'is' : 'are'} still to give.` : '';
  return `${s.maple_marks} marked by Maple, ${s.teacher_marks} by you.${left}`;
}

export type SendState = 'wait' | 'ready' | 'sent' | 'correct';
/** Whether the result can go: once every answer is marked, and again when a mark has changed since. */
export function sendState(s: PaperSheet): SendState {
  if (s.to_mark > 0) return 'wait';
  if (s.sent_score === null) return 'ready';
  return s.changed ? 'correct' : 'sent';
}
