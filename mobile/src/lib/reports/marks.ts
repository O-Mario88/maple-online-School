import { trimDecimal } from '@/lib/learning/work';

import type { SubjectMark } from './queries';

/** Formative work is marked out of 20 and the end-of-term exam out of 80 (NCDC). */
export const FORMATIVE_MAX = 20;
export const SUMMATIVE_MAX = 80;

/** A typed score as a number from 0 to max, or null if it isn't one. */
export function parseMark(text: string, max: number): number | null {
  const trimmed = text.trim();
  if (trimmed === '') return null;
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value < 0 || value > max) return null;
  return value;
}

/** How a mark was entered: whole, out of 100, or as classwork and the exam. */
export const markParts = (m: SubjectMark): string =>
  m.out_of_100 ? `${trimDecimal(m.total_score ?? m.summative_score)} out of 100` : `${trimDecimal(m.formative_score)}/${FORMATIVE_MAX} + ${trimDecimal(m.summative_score)}/${SUMMATIVE_MAX}`;

/** One marked subject on a learner's home: its total out of 100 and its grade. */
export interface SubjectResult {
  subject: string;
  score: number;
  grade: string | null;
}

/** The learner's marked subjects, best first; subjects not yet marked are left out. */
export function mySubjects(marks: readonly SubjectMark[]): SubjectResult[] {
  return marks
    .filter((m) => m.total_score != null && Number.isFinite(Number(m.total_score)) && Boolean(m.subject_name))
    .map((m) => ({ subject: m.subject_name, score: Number(m.total_score), grade: m.grade_letter }))
    .sort((a, b) => b.score - a.score);
}

/**
 * The mean of the learner's subject totals, rounded to a whole mark: the same figure their report
 * card shows (api db/queries/reports.sql StudentTermAverage). Null until a subject is marked.
 */
export function termAverage(marks: readonly SubjectMark[]): number | null {
  const scores = marks
    .filter((m) => m.total_score != null && Number.isFinite(Number(m.total_score)))
    .map((m) => Number(m.total_score));
  if (scores.length === 0) return null;
  return Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
}
