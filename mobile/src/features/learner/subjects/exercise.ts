/**
 * A learner's exercises (docs/curriculum-cbc.md phase 5d): what they type turned into the API's answers, what was
 * expected and what they gave said in words once Maple has marked it, the row and badge each exercise has in its
 * subject, and the resources that revisit the outcome. Practice is never part of a learner's competency record.
 */
import type { BadgeTone } from '@/components/ui';
import type { components } from '@/lib/api/schema';
import { PRACTICE_FROM, READY_FROM } from '@/lib/bands';

export type ExerciseSummary = components['schemas']['ExerciseSummary'];
export type ExercisePractice = components['schemas']['ExercisePractice'];
export type LearnerExerciseQuestion = components['schemas']['LearnerExerciseQuestion'];
export type ExerciseAnswer = components['schemas']['ExerciseAnswer'];
export type ExerciseResult = components['schemas']['ExerciseResult'];
export type ExerciseAttempt = components['schemas']['ExerciseAttempt'];
export type SelfCheck = NonNullable<ExerciseAttempt['self_checks'][string]>;
type Difficulty = components['schemas']['ExerciseDifficulty'];
type QuestionType = components['schemas']['ExerciseQuestionType'];

/** What the learner has typed or chosen for a question so far. */
export interface AnswerDraft {
  choice?: number;
  text?: string;
  number?: string;
  matches?: readonly (string | null)[];
}
export type Drafts = Readonly<Record<string, AnswerDraft>>;

/** The answers of an unchecked try as the page and the device keep them: one text, '' before the first. */
export function draftsFrom(written: string): Drafts {
  try {
    const drafts: unknown = JSON.parse(written || '{}');
    return typeof drafts === 'object' && drafts !== null ? (drafts as Drafts) : {};
  } catch {
    return {};
  }
}

/**
 * What a try counts for (api/internal/mastery/snapshot.go): the first shows what they know; after it they have seen the
 * answers. A subject studied alone is keyed subject-ID and has no teacher to see it.
 */
export function firstTryNote(subjectKey: string): string {
  const seen = subjectKey.startsWith('class-') ? ', and your teacher sees it' : '';
  return `Your first try can count in your Skill Tree${seen}. After that it is practice, so try it as often as you like.`;
}

export const DIFFICULTY: Readonly<Record<Difficulty, string>> = { foundation: 'Foundation', standard: 'Standard', advanced: 'Advanced' };

/** How a try reads once marked; check until every written answer has the learner's word on it. */
export const ATTEMPT_STATUS: Readonly<Record<ExerciseAttempt['status'], { label: string; tone: BadgeTone; body: string }>> = {
  check: { label: 'Check your written answers', tone: 'info', body: 'Compare each written answer with the model answer and say how close you came.' },
  secure: { label: 'Secure', tone: 'good', body: 'You have this outcome. Try a harder exercise, or come back later to keep it fresh.' },
  developing: { label: 'Developing', tone: 'info', body: 'Nearly there. Read the explanations, revisit the topic and try again.' },
  gap: { label: 'Gap', tone: 'warning', body: 'This outcome needs more practice. Revisit the topic below, then try again.' },
};

export const SELF_CHECK_LABELS: Readonly<Record<SelfCheck, string>> = { got_it: 'Got it', partly: 'Partly', not_yet: 'Not yet' };
export const SELF_CHECKS = Object.keys(SELF_CHECK_LABELS) as SelfCheck[];

const WRITTEN: readonly QuestionType[] = ['structured', 'written_explanation', 'problem_solving', 'data_interpretation', 'practical_observation'];
export const isWritten = (type: QuestionType): boolean => WRITTEN.includes(type);

/** A number whose thousands are set apart with commas or spaces: 8,000 or 1 250 000.5. */
const GROUPED = /^[+-]?\d{1,3}([, ]\d{3})+(\.\d+)?$/;

function numberOf(raw: string | undefined): number | null {
  const typed = (raw ?? '').trim();
  const text = GROUPED.test(typed) ? typed.replace(/[, ]/g, '') : typed;
  if (!text) return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}

/** The API's answer to q from what the learner gave, or null while it is incomplete. */
export function answerOf(q: LearnerExerciseQuestion, d: AnswerDraft | undefined): ExerciseAnswer | null {
  if (!d) return null;
  switch (q.type) {
    case 'multiple_choice':
      return d.choice !== undefined && d.choice >= 0 && d.choice < q.options.length ? { choice: d.choice } : null;
    case 'calculation': {
      const n = numberOf(d.number);
      return n === null ? null : { number: n };
    }
    case 'matching': {
      const matches = d.matches ?? [];
      const chosen = matches.filter((m): m is string => typeof m === 'string' && m !== '');
      return matches.length === q.lefts.length && chosen.length === matches.length ? { matches: chosen } : null;
    }
  }
  const text = (d.text ?? '').trim();
  return text ? { text } : null;
}

/** Every question's answer, by id, and the numbers of those still unanswered. */
export function toAnswers(questions: readonly LearnerExerciseQuestion[], drafts: Drafts): { answers: Record<string, ExerciseAnswer>; missing: number[] } {
  const answers: Record<string, ExerciseAnswer> = {};
  const missing: number[] = [];
  questions.forEach((q, i) => {
    const a = answerOf(q, drafts[String(q.id)]);
    if (a) answers[String(q.id)] = a;
    else missing.push(i + 1);
  });
  return { answers, missing };
}

/** "Answer questions 2, 3 and 5 before you check your work." */
export function missingLine(missing: readonly number[]): string {
  if (missing.length === 1) return `Answer question ${missing[0]} before you check your work.`;
  const list = `${missing.slice(0, -1).join(', ')} and ${missing.at(-1)}`;
  return `Answer questions ${list} before you check your work.`;
}

const withUnit = (n: number, unit: string) => (unit ? `${n} ${unit}` : String(n));

/** What was expected, once the learner has tried: the right option, the accepted answers, the number, the pairs or the model answer. */
export function expectedAnswer(q: LearnerExerciseQuestion): string {
  switch (q.type) {
    case 'multiple_choice':
      return q.answer === undefined ? '' : (q.options[q.answer] ?? '');
    case 'short_answer':
      return (q.accepted ?? []).join(' or ');
    case 'calculation':
      if (q.number === undefined) return '';
      return q.tolerance ? `${withUnit(q.number, q.unit)} (within ${q.tolerance})` : withUnit(q.number, q.unit);
    case 'matching':
      return (q.pairs ?? []).map((p) => `${p.left} → ${p.right}`).join('; ');
  }
  return q.model_answer ?? '';
}

/** What the learner gave, in words. */
export function givenAnswer(q: LearnerExerciseQuestion, a: ExerciseAnswer | undefined): string {
  if (!a) return '';
  switch (q.type) {
    case 'multiple_choice':
      return a.choice === undefined ? '' : (q.options[a.choice] ?? '');
    case 'calculation':
      return a.number === undefined ? '' : withUnit(a.number, q.unit);
    case 'matching':
      return q.lefts.map((l, i) => `${l} → ${a.matches?.[i] ?? ''}`).join('; ');
  }
  return a.text ?? '';
}

/** "Fractions · Foundation · 5 questions" */
export function exerciseLine(e: ExerciseSummary): string {
  return [e.topic_name, DIFFICULTY[e.difficulty], `${e.questions} ${e.questions === 1 ? 'question' : 'questions'}`, e.status === 'archived' ? 'Closed' : '']
    .filter(Boolean)
    .join(' · ');
}

/** The learner's best score as a badge, coloured by what it says about the outcome; none before they try. */
export function exerciseBadge(e: ExerciseSummary): { label: string; tone: BadgeTone } | null {
  if (e.attempts === 0 || e.best === null) return null;
  const tone: BadgeTone = e.best >= READY_FROM ? 'good' : e.best >= PRACTICE_FROM ? 'info' : 'warning';
  return { label: `Best ${e.best}%`, tone };
}

/** The exercise in the address, when it is one of the subject's. */
export function parseExercise(param: string | string[] | undefined, exercises: readonly { id: number }[]): number | null {
  if (typeof param !== 'string' || !/^\d{1,18}$/.test(param)) return null;
  const id = Number(param);
  return exercises.some((e) => e.id === id) ? id : null;
}

/** The topic's resources that cover the outcome the exercise practises. */
export function followUps<T extends { outcomes: readonly number[] }>(resources: readonly T[], outcome: number | null | undefined): T[] {
  if (outcome === null || outcome === undefined) return [];
  return resources.filter((r) => r.outcomes.includes(outcome));
}
