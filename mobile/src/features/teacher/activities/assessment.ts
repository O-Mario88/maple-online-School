/**
 * A teacher's assessment of a learner's Activity of Integration (docs/curriculum-cbc.md §9, part 5a) as Marking
 * edits it: a level for every rubric criterion, marks where the criterion has them, a comment, and feedback. It
 * checks what the API checks (POST /api/v1/activities/attempts/{id}/assessment/), in the same order.
 */
import type { components } from '@/lib/api/schema';

export type RubricCriterion = components['schemas']['ActivityCriterion'];
export type AssessmentInput = components['schemas']['ActivityAssessmentInput'];
type Level = components['schemas']['ActivityLevel'];
export type AssessmentOutcome = AssessmentInput['outcome'];

export interface CriterionMark {
  level: Level | null;
  marks: string;
  comment: string;
}

export interface AssessmentDraft {
  feedback: string;
  criteria: Record<number, CriterionMark>;
}

const blank: CriterionMark = { level: null, marks: '', comment: '' };

export function emptyAssessment(criteria: readonly RubricCriterion[]): AssessmentDraft {
  return { feedback: '', criteria: Object.fromEntries(criteria.map((c) => [c.id, { ...blank }])) };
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

export function assessmentProblems(d: AssessmentDraft, criteria: readonly RubricCriterion[], outcome: AssessmentOutcome, allowRevision: boolean): string[] {
  const out: string[] = [];
  if (outcome === 'returned' && !allowRevision) out.push('This activity doesn’t let learners improve and resubmit.');
  else if (outcome === 'returned' && !d.feedback.trim()) out.push('Say what the learner should improve.');
  for (const c of criteria) {
    const mark = d.criteria[c.id] ?? blank;
    if (!mark.level) out.push(`Choose a level for “${c.name}”.`);
    if (Number.isNaN(marksOf(mark.marks, c.max_marks))) out.push(`Marks for “${c.name}” run from 0 to ${c.max_marks}.`);
  }
  return out;
}

/** What the API reads. Call it once assessmentProblems is empty. */
export function toAssessmentInput(d: AssessmentDraft, criteria: readonly RubricCriterion[], outcome: AssessmentOutcome): AssessmentInput {
  return {
    outcome,
    feedback: d.feedback.trim(),
    criteria: criteria.map((c) => {
      const mark = d.criteria[c.id] ?? blank;
      return { criterion_id: c.id, level: mark.level ?? 'further_practice', marks: marksOf(mark.marks, c.max_marks), comment: mark.comment.trim() };
    }),
  };
}
