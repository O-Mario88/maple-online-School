/**
 * A teacher's assessment of a learner's Activity of Integration or practical (docs/curriculum-cbc.md §9, parts 5a and
 * 5c) as Marking edits it: a level for every rubric criterion, marks where the criterion has them, a comment, and
 * feedback; for a practical, how the teacher saw it done. It checks what the API checks
 * (POST /api/v1/activities/attempts/{id}/assessment/), in the same order.
 */
import type { components } from '@/lib/api/schema';
import { GRID_PARTS, type GridPartKey, type GridScores } from '@/lib/curriculum/score-grid';

import type { VerificationMethod } from './practical-form';

export type RubricCriterion = components['schemas']['ActivityCriterion'];
export type AssessmentInput = components['schemas']['ActivityAssessmentInput'];
type Level = components['schemas']['ActivityLevel'];
export type AssessmentOutcome = AssessmentInput['outcome'];

export interface CriterionMark {
  level: Level | null;
  marks: string;
  comment: string;
}

/** How the teacher saw a practical done, and whether the learner used its alternative. */
export interface VerificationDraft {
  method: VerificationMethod | null;
  alternativeUsed: boolean;
  note: string;
}

/** The output's score on NCDC's grid, part by part; null is not scored yet. */
export type ScoresDraft = Record<GridPartKey, number | null>;

export interface AssessmentDraft {
  feedback: string;
  criteria: Record<number, CriterionMark>;
  verification: VerificationDraft;
  scores: ScoresDraft;
  /** The score on each basis of assessment, in order, for an S5–S6 Activity of Integration; null is not scored yet. */
  basisScores: (number | null)[];
}

const blank: CriterionMark = { level: null, marks: '', comment: '' };

export function emptyAssessment(criteria: readonly RubricCriterion[], bases = 0): AssessmentDraft {
  return {
    feedback: '',
    criteria: Object.fromEntries(criteria.map((c) => [c.id, { ...blank }])),
    verification: { method: null, alternativeUsed: false, note: '' },
    scores: { relevance: null, accuracy: null, coherence: null, excellence: null },
    basisScores: Array.from({ length: bases }, () => null),
  };
}

/** The draft with the marks a group already shares filled in: they are the group's, so each member's assessment carries them. */
export function withTeamMarks(d: AssessmentDraft, marks: readonly components['schemas']['ActivityCriterionResult'][]): AssessmentDraft {
  const given = marks.map((m) => [m.criterion_id, { level: m.level, marks: m.marks == null ? '' : String(m.marks), comment: m.comment ?? '' }] as const);
  return { ...d, criteria: { ...d.criteria, ...Object.fromEntries(given) } };
}

/** The draft with one basis of assessment scored. */
export function setBasisScore(d: AssessmentDraft, index: number, score: number | null): AssessmentDraft {
  return { ...d, basisScores: d.basisScores.map((s, i) => (i === index ? score : s)) };
}

const wholeBasisScores = (s: readonly (number | null)[]): number[] | null => (s.length > 0 && s.every((v) => v !== null) ? (s as number[]) : null);

/** The draft with one part of the grid scored. */
export function setScore(d: AssessmentDraft, part: GridPartKey, score: number | null): AssessmentDraft {
  return { ...d, scores: { ...d.scores, [part]: score } };
}

/** The four scores once every part has one; null until then. */
function wholeScores(s: ScoresDraft): GridScores | null {
  const { relevance, accuracy, coherence, excellence } = s;
  if (relevance === null || accuracy === null || coherence === null || excellence === null) return null;
  return { relevance, accuracy, coherence, excellence };
}

/** The draft with one criterion changed; the others are the same objects. */
export function setCriterion(d: AssessmentDraft, id: number, change: Partial<CriterionMark>): AssessmentDraft {
  return { ...d, criteria: { ...d.criteria, [id]: { ...(d.criteria[id] ?? blank), ...change } } };
}

/** Marks typed for a criterion: null for none (or a criterion without marks), NaN for anything not a whole number in range. */
function marksOf(raw: string, max: number | null): number | null {
  const text = raw.trim();
  if (!text || max === null) return null;
  const n = Number(text);
  return /^\d+$/.test(text) && n <= max ? n : Number.NaN;
}

/**
 * What stops the assessment. needsVerification is a supervised practical nobody has verified yet: it is assessed
 * only once the teacher says how they saw it done. grid is an activity scored on NCDC's grid: assessed work needs all
 * four scores, returned work all or none. bases is how many bases of assessment an S5–S6 Activity of Integration is
 * scored on, which work needs the same way.
 */
export function assessmentProblems(
  d: AssessmentDraft,
  criteria: readonly RubricCriterion[],
  outcome: AssessmentOutcome,
  allowRevision: boolean,
  needsVerification = false,
  grid = false,
  bases = 0,
): string[] {
  const out: string[] = [];
  if (outcome === 'returned' && !allowRevision) out.push('This activity doesn’t let learners improve and resubmit.');
  else if (outcome === 'returned' && !d.feedback.trim()) out.push('Say what the learner should improve.');
  for (const c of criteria) {
    const mark = d.criteria[c.id] ?? blank;
    if (!mark.level) out.push(`Choose a level for “${c.name}”.`);
    if (Number.isNaN(marksOf(mark.marks, c.max_marks))) out.push(`Marks for “${c.name}” run from 0 to ${c.max_marks}.`);
  }
  if (needsVerification && outcome === 'assessed' && !d.verification.method) out.push('Say how you saw the learner carry out the practical. A video alone is not proof.');
  if (grid && !wholeScores(d.scores)) {
    const any = GRID_PARTS.some((p) => d.scores[p.key] !== null);
    if (outcome === 'assessed') out.push('Score relevance, accuracy, coherence and excellence.');
    else if (any) out.push('Give all four scores, or none.');
  }
  if (bases > 0 && !wholeBasisScores(d.basisScores)) {
    if (outcome === 'assessed') out.push('Score every basis of assessment.');
    else if (d.basisScores.some((v) => v !== null)) out.push('Score every basis, or none.');
  }
  return out;
}

/** What the API reads. Call it once assessmentProblems is empty. */
export function toAssessmentInput(d: AssessmentDraft, criteria: readonly RubricCriterion[], outcome: AssessmentOutcome): AssessmentInput {
  const v = d.verification;
  return {
    outcome,
    feedback: d.feedback.trim(),
    criteria: criteria.map((c) => {
      const mark = d.criteria[c.id] ?? blank;
      return { criterion_id: c.id, level: mark.level ?? 'further_practice', marks: marksOf(mark.marks, c.max_marks), comment: mark.comment.trim() };
    }),
    verification: v.method ? { method: v.method, alternative_used: v.alternativeUsed, note: v.note.trim() } : null,
    scores: wholeScores(d.scores),
    basis_scores: wholeBasisScores(d.basisScores) ?? [],
  };
}
