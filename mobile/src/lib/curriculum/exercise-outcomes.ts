/**
 * Confirming which learning outcome each question of one of Maple's exercises teaches
 * (/api/v1/activities/exercises/{id}/outcomes/). A person who has read the questions says so; none is ever guessed.
 */
import type { components } from '@/lib/api/schema';
import { dayMonthYear } from '@/lib/format/dates';

export type ReviewedExercise = components['schemas']['Exercise'];
export type ExerciseOutcomesInput = components['schemas']['ExerciseOutcomesInput'];
type Question = components['schemas']['ExerciseQuestion'];
type Outcome = Pick<components['schemas']['Competency'], 'id' | 'description'>;

/** The key of the choice that leaves a question on the exercise's own outcome. */
export const SAME = 'same';

export interface OutcomeDraft {
  readonly outcome: number | null;
  /** The outcome of each question, by its id; null for the exercise's own. */
  readonly questions: Readonly<Record<number, number | null>>;
}

export function outcomeDraft(e: ReviewedExercise): OutcomeDraft {
  return { outcome: e.outcome_id, questions: Object.fromEntries(e.questions.map((q) => [q.id, q.outcome_id])) };
}

/** Choosing the exercise's own outcome, which the questions already on it then follow. */
export function withOwn(d: OutcomeDraft, outcome: number): OutcomeDraft {
  return { outcome, questions: Object.fromEntries(Object.entries(d.questions).map(([id, own]) => [id, own === outcome ? null : own])) };
}

/** What a question's box offers: the exercise's own outcome, then the topic's others. */
export function questionChoices(outcomes: readonly Outcome[], own: number | null): { key: string; label: string }[] {
  return [{ key: SAME, label: 'The same as the exercise' }, ...outcomes.filter((o) => o.id !== own).map((o) => ({ key: String(o.id), label: o.description }))];
}

export const choiceOf = (outcome: number | null): string => (outcome === null ? SAME : String(outcome));
export const outcomeOf = (key: string): number | null => (key === SAME ? null : Number(key));

/** What to send, or null until the exercise's own outcome is chosen. */
export function outcomesInput(e: ReviewedExercise, d: OutcomeDraft): ExerciseOutcomesInput | null {
  if (d.outcome === null) return null;
  return { outcome_id: d.outcome, questions: e.questions.map((q) => ({ id: q.id, outcome_id: d.questions[q.id] ?? null })) };
}

/** A question's right answer in one line, so its reviewer can judge what it teaches. */
export function answerLine(q: Question): string {
  if (q.answer !== null && q.options[q.answer] !== undefined) return q.options[q.answer];
  if (q.number !== null) return [String(q.number), q.unit].filter(Boolean).join(' ');
  if (q.pairs.length > 0) return q.pairs.map((p) => `${p.left}: ${p.right}`).join(', ');
  return q.accepted.length > 0 ? q.accepted.join(' or ') : q.model_answer;
}

/** "Confirmed by Amina Kato on 2 January 2027", or that nobody has yet. */
export function confirmedLine(e: ReviewedExercise): string {
  if (!e.outcomes_checked_at) return 'Nobody has confirmed these yet.';
  return `Confirmed${e.outcomes_checked_by ? ` by ${e.outcomes_checked_by}` : ''} on ${dayMonthYear(e.outcomes_checked_at)}.`;
}
