/**
 * A teacher's review of the answers to one of their questions (School Network's Q&A): the question as
 * the learners saw it, then each learner's answer with the teacher's feedback and helpful mark. Only
 * the asking teacher gets every answer (the API decides); learners' answers never go wider than that.
 */
import type { components } from '@/lib/api/schema';

import { agoLabel, type ApiNetPost } from './from-api';

export type ApiNetAnswer = components['schemas']['NetAnswer'];

export interface AnswerReview {
  id: string;
  name: string;
  ago: string;
  body: string;
  helpful: boolean;
  feedback: string;
}

export interface QuestionReview {
  id: string;
  /** "Question (S3 Science)". */
  tag: string;
  title: string;
  prompt: string;
  answered: number;
  /** ISO time it closes, or null when open-ended. */
  due: string | null;
  answers: readonly AnswerReview[];
}

export const reviewHref = (id: string) => `/network/questions/${id}`;

export function reviewFrom(q: ApiNetPost, answers: readonly ApiNetAnswer[], now: Date = new Date()): QuestionReview {
  const level = [q.level_name, q.subject].filter(Boolean).join(' ');
  return {
    id: String(q.id),
    tag: level ? `Question (${level})` : 'Question',
    title: q.title || q.body,
    prompt: q.title ? q.body : '',
    answered: q.answers,
    due: q.due_at,
    answers: answers.map((a) => ({ id: String(a.id), name: a.learner_name, ago: agoLabel(a.created_at, now), body: a.body, helpful: a.helpful, feedback: a.feedback })),
  };
}
