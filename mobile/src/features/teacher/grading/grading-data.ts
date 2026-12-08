/**
 * View-model helpers for the Teacher Rapid Speed-Grader (/teach/grading).
 * Shared between live Go API data and sample preview data.
 */
import { API_URL } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import type { SpeedGrader } from '@/mock/teacher-speed-grader';

export type GradingStatus = 'needs_review' | 'ai_scored' | 'graded';
export type QueueFilter = 'toGrade' | 'graded' | 'all';
export type AvatarSource = number | { readonly uri: string };

export interface RubricCriterionDef {
  readonly key: 'correctness' | 'method' | 'communication' | 'presentation';
  readonly title: string;
  readonly description: string;
  readonly weight: number; // sums to 1.0
}

export const RUBRIC_DEFS: readonly RubricCriterionDef[] = [
  {
    key: 'correctness',
    title: 'Correctness',
    description: 'Accurate solutions and final answers.',
    weight: 0.4,
  },
  {
    key: 'method',
    title: 'Working & Method',
    description: 'Clear, logical step-by-step algebra.',
    weight: 0.3,
  },
  {
    key: 'communication',
    title: 'Communication',
    description: 'Clear explanation and mathematical notation.',
    weight: 0.2,
  },
  {
    key: 'presentation',
    title: 'Presentation',
    description: 'Neat, organized, and easy to follow.',
    weight: 0.1,
  },
] as const;

export const QUICK_COMMENTS = [
  'Great effort!',
  'Check this step',
  'Show more working',
  'Well done!',
  'Review the method',
  'Presentation can be neater',
] as const;

export interface GradingAssignment {
  readonly id: number;
  readonly title: string;
  readonly instructions: string;
  readonly maxScore: number;
  readonly dueAt: string | null;
  readonly totalSubmissions: number;
  readonly gradedCount: number;
}

export interface WorkedStep {
  readonly question: string;
  readonly working: string;
  readonly answer: string;
  readonly highlight: string;
}

export interface GradingSubmission {
  readonly id: number;
  readonly assessmentId: number;
  readonly studentId: number;
  readonly studentName: string;
  readonly studentEmail: string;
  readonly avatar: AvatarSource | null;
  readonly status: GradingStatus;
  readonly submittedAt: string | null;
  readonly filename: string;
  readonly answerText: string;
  readonly steps: readonly WorkedStep[];
  readonly score: number | null;
  readonly suggestedScore: number | null;
  readonly maxScore: number;
  readonly feedback: string;
  readonly gradedAt: string | null;
  readonly rubricScores: Readonly<Record<string, number>>;
  readonly quickComments: readonly string[];
}

export interface GradingViewModel {
  readonly assignments: readonly GradingAssignment[];
  readonly activeAssignment: GradingAssignment | null;
  readonly counts: { readonly toGrade: number; readonly graded: number; readonly total: number };
  readonly submissions: readonly GradingSubmission[];
}

export function resolveAvatar(raw: string): AvatarSource | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return { uri: trimmed };
  return { uri: `${API_URL.replace(/\/+$/, '')}/${trimmed.replace(/^\/+/, '')}` };
}

export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

export function criterionMaxes(maxScore: number): Record<RubricCriterionDef['key'], number> {
  const total = Math.max(1, Math.round(maxScore));
  const correctness = Math.round(total * 0.4);
  const method = Math.round(total * 0.3);
  const communication = Math.round(total * 0.2);
  const presentation = Math.max(0, total - correctness - method - communication);
  return { correctness, method, communication, presentation };
}

export function initialRubricFor(
  sub: GradingSubmission,
): Record<RubricCriterionDef['key'], number> {
  const maxes = criterionMaxes(sub.maxScore);
  if (
    sub.rubricScores &&
    typeof sub.rubricScores.correctness === 'number' &&
    typeof sub.rubricScores.method === 'number'
  ) {
    return {
      correctness: Math.min(maxes.correctness, Math.max(0, sub.rubricScores.correctness)),
      method: Math.min(maxes.method, Math.max(0, sub.rubricScores.method)),
      communication: Math.min(maxes.communication, Math.max(0, sub.rubricScores.communication ?? 0)),
      presentation: Math.min(maxes.presentation, Math.max(0, sub.rubricScores.presentation ?? 0)),
    };
  }
  const target = sub.score ?? sub.suggestedScore ?? Math.round(sub.maxScore * 0.78);
  const ratio = sub.maxScore > 0 ? Math.min(1, Math.max(0, target / sub.maxScore)) : 0.78;
  const correctness = Math.min(maxes.correctness, Math.round(maxes.correctness * ratio));
  const method = Math.min(maxes.method, Math.round(maxes.method * ratio));
  const communication = Math.min(maxes.communication, Math.round(maxes.communication * ratio));
  const presentation = Math.min(
    maxes.presentation,
    Math.max(0, target - correctness - method - communication),
  );
  return { correctness, method, communication, presentation };
}

export function sumRubric(rubric: Readonly<Record<string, number>>): number {
  return (
    (rubric.correctness ?? 0) +
    (rubric.method ?? 0) +
    (rubric.communication ?? 0) +
    (rubric.presentation ?? 0)
  );
}

export function gradeBand(score: number, maxScore: number): { label: string; tone: 'good' | 'warning' | 'danger' } {
  const pct = maxScore > 0 ? (score / maxScore) * 100 : 0;
  if (pct >= 85) return { label: 'A (Excellent)', tone: 'good' };
  if (pct >= 70) return { label: 'B (Good)', tone: 'good' };
  if (pct >= 55) return { label: 'C (Credit)', tone: 'warning' };
  return { label: 'D (Needs Support)', tone: 'danger' };
}

export function statusLabel(status: GradingStatus): string {
  if (status === 'graded') return 'Graded';
  if (status === 'ai_scored') return 'AI Scored';
  return 'Needs Review';
}

export function formatSubmittedTime(iso: string | null): string {
  if (!iso) return 'Recently submitted';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `Submitted ${d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}, ${d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
}

export function formatDueLabel(iso: string | null): string {
  if (!iso) return 'No due date';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `Due ${d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`;
}

export function filterQueue(
  submissions: readonly GradingSubmission[],
  filter: QueueFilter,
  query: string,
): GradingSubmission[] {
  const q = query.trim().toLowerCase();
  return submissions.filter((s) => {
    if (filter === 'toGrade' && s.status === 'graded') return false;
    if (filter === 'graded' && s.status !== 'graded') return false;
    if (!q) return true;
    return (
      s.studentName.toLowerCase().includes(q) ||
      s.studentEmail.toLowerCase().includes(q) ||
      s.filename.toLowerCase().includes(q)
    );
  });
}

export function fromApi(data: components['schemas']['TeacherGradingPage']): GradingViewModel {
  const assignments: GradingAssignment[] = data.assignments.map((a) => ({
    id: a.id,
    title: a.title,
    instructions: a.instructions,
    maxScore: a.max_score,
    dueAt: a.due_at ?? null,
    totalSubmissions: a.total_submissions,
    gradedCount: a.graded_count,
  }));
  const activeAssignment: GradingAssignment | null = data.active_assignment
    ? {
        id: data.active_assignment.id,
        title: data.active_assignment.title,
        instructions: data.active_assignment.instructions,
        maxScore: data.active_assignment.max_score,
        dueAt: data.active_assignment.due_at ?? null,
        totalSubmissions: data.active_assignment.total_submissions,
        gradedCount: data.active_assignment.graded_count,
      }
    : null;
  const submissions: GradingSubmission[] = data.submissions.map((s) => ({
    id: s.id,
    assessmentId: s.assessment_id,
    studentId: s.student_id,
    studentName: s.student_name,
    studentEmail: s.student_email,
    avatar: resolveAvatar(s.avatar_url),
    status: s.status,
    submittedAt: s.submitted_at ?? null,
    filename: s.filename,
    answerText: s.answer_text,
    steps: s.steps.map((st) => ({
      question: st.question,
      working: st.working,
      answer: st.answer,
      highlight: st.highlight,
    })),
    score: s.score ?? null,
    suggestedScore: s.suggested_score ?? null,
    maxScore: s.max_score,
    feedback: s.feedback,
    gradedAt: s.graded_at ?? null,
    rubricScores: s.rubric_scores ?? {},
    quickComments: s.quick_comments ?? [],
  }));
  return {
    assignments,
    activeAssignment,
    counts: {
      toGrade: data.counts.to_grade,
      graded: data.counts.graded,
      total: data.counts.total,
    },
    submissions,
  };
}

const SAMPLE_STEPS: readonly WorkedStep[] = [
  {
    question: 'Q1. Solve x² − 5x + 6 = 0 by factorisation.',
    working: 'Find factors of +6 that sum to −5: (−2) and (−3).\n(x − 2)(x − 3) = 0',
    answer: 'x = 2 or x = 3',
    highlight: 'Correct factor pair and roots.',
  },
  {
    question: 'Q2. Solve 2x² + 3x − 2 = 0.',
    working: 'Split middle term: 2x² + 4x − x − 2 = 0\n2x(x + 2) − 1(x + 2) = 0 ⇒ (2x − 1)(x + 2) = 0',
    answer: 'x = 0.5 or x = −2',
    highlight: 'Clear grouping method.',
  },
  {
    question: 'Q3. Solve x² + 4x − 12 = 0 using the quadratic formula.',
    working: 'a = 1, b = 4, c = −12\nDiscriminant: b² − 4ac = 16 − 4(1)(12) = −32',
    answer: 'No real roots',
    highlight: 'Check sign of c = −12 in 4ac (should be +48, discriminant = 64).',
  },
];

export function fromMock(g: SpeedGrader): GradingViewModel {
  const activeAssignment: GradingAssignment = {
    id: 1,
    title: g.title,
    instructions: 'Solve all 3 quadratic equations showing each factorisation or quadratic formula step clearly.',
    maxScore: 100,
    dueAt: '2026-10-31T23:59:00Z',
    totalSubmissions: g.submissions.length,
    gradedCount: g.submissions.filter((s) => s.status === 'Graded').length,
  };
  const submissions: GradingSubmission[] = g.submissions.map((s, idx) => {
    const status: GradingStatus =
      s.status === 'Graded' ? 'graded' : s.status === 'AI Scored' ? 'ai_scored' : 'needs_review';
    return {
      id: idx + 1,
      assessmentId: 1,
      studentId: idx + 100,
      studentName: s.name,
      studentEmail: `${s.name.toLowerCase().replace(/[^a-z]/g, '')}@maple.school`,
      avatar: s.photo,
      status,
      submittedAt: s.submittedAt,
      filename: s.filename,
      answerText: `Completed all 3 quadratic problems (${s.filename}).`,
      steps: SAMPLE_STEPS,
      score: s.score,
      suggestedScore: status === 'ai_scored' ? s.score : null,
      maxScore: s.maxScore,
      feedback: status === 'graded' ? 'Solid factorisation on Q1 and Q2. Double-check Q3 sign.' : '',
      gradedAt: status === 'graded' ? '2026-10-28T12:00:00Z' : null,
      rubricScores: {},
      quickComments: status === 'graded' ? ['Great effort!'] : [],
    };
  });
  const graded = submissions.filter((s) => s.status === 'graded').length;
  return {
    assignments: [activeAssignment],
    activeAssignment,
    counts: { toGrade: submissions.length - graded, graded, total: submissions.length },
    submissions,
  };
}
