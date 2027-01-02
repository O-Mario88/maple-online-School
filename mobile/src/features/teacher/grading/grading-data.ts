/**
 * View-model helpers for the Teacher Rapid Speed-Grader (/teach/grading).
 * Shared between live Go API data and sample preview data.
 */
import { API_URL } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import { type Identifier, IDENTIFIER_LEVEL, identifierFor, RACE } from '@/lib/cbc';
import { bandFor, type WorkBand } from '@/lib/work/bands';
import { lateBy } from '@/lib/work/late';
import type { SpeedGrader } from '@/mock/teacher-speed-grader';

export type GradingStatus = 'needs_review' | 'ai_scored' | 'graded' | 'returned';
export type QueueFilter = 'toGrade' | 'graded' | 'all';
export type AvatarSource = number | { readonly uri: string };

export interface RubricCriterionDef {
  readonly key: string;
  readonly title: string;
  readonly description: string;
  readonly weight: number; // sums to 1.0
  /** Set on a criterion of the teacher's own rubric: the marks the API gives it. */
  readonly marks?: number;
  /** The learning outcome its marks speak for. */
  readonly outcome?: { readonly id: number; readonly text: string };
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

/** RACE, for work done in the Assignment Workspace: the learner is shown these four before they submit. */
export const RACE_DEFS: readonly RubricCriterionDef[] = RACE.map((r) => ({ key: r.key, title: r.label, description: `${r.hint}.`, weight: 1 / RACE.length }));

/** Where the sample's unmarked paper starts, as the design draws it. Real work nobody has marked starts at nothing. */
const SAMPLE_STARTING_SHARE = 0.78;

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
  /** A set past paper, marked answer by answer. */
  readonly isPaper?: boolean;
}

export interface WorkedStep {
  readonly question: string;
  readonly working: string;
  readonly answer: string;
  readonly highlight: string;
}

/** What the learner handed in from their Assignment Workspace. */
export interface HandIn {
  readonly solution: string;
  readonly finalAnswer: string;
  readonly graph: string;
  readonly code: string;
  readonly codeLanguage: string;
  readonly files: readonly { readonly key: string; readonly name: string; readonly kind: 'text' | 'image' | 'audio' | 'other'; readonly sizeBytes: number; readonly path: string; readonly addedAt: string | null }[];
}

/** A mark the teacher has begun, which only they see until they submit it. */
export interface KeptMark {
  /** Null until every criterion is marked. */
  readonly score: number | null;
  readonly feedback: string;
  readonly rubricScores: Readonly<Record<string, number>>;
  readonly quickComments: readonly string[];
  /** Why the mark the learner has changes. */
  readonly reason: string;
}

/** One time a hand-in went back for changes, with the work as it was then. */
export interface ReturnedWork {
  readonly id: number;
  readonly note: string;
  readonly handInBy: string;
  readonly returnedAt: string;
  readonly handedInAt: string | null;
  /** Null while the learner still has it. */
  readonly cameBackAt: string | null;
  readonly answerText: string;
  readonly handIn: HandIn | null;
}

/** One time the learner handed the work in, as it was then. */
export interface Attempt {
  readonly number: number;
  readonly handedInAt: string | null;
  /** How long after it was due, 0 in time. */
  readonly lateSeconds: number;
  readonly understanding: string;
  readonly plan: string;
  readonly answerText: string;
  readonly handIn: HandIn | null;
}

/** The wording a piece of work shares with classmates'. */
export interface SharedWords {
  /** False where too little was typed to compare. */
  readonly compared: boolean;
  readonly matches: readonly { readonly submissionId: number; readonly studentName: string; readonly percent: number; readonly passages: readonly string[] }[];
}

/** What classmates said about a piece of work, and how many its learner reviewed. */
export interface PeerReviewed {
  readonly given: number;
  readonly reviews: readonly components['schemas']['PeerReviewGiven'][];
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
  /** Null when the work came another way, such as answers to questions. */
  readonly handIn: HandIn | null;
  readonly steps: readonly WorkedStep[];
  readonly score: number | null;
  readonly suggestedScore: number | null;
  /** The suggestion's marks by criterion, where it was made on the teacher's own rubric; the sample has only a score. */
  readonly suggestedMarks?: Readonly<Record<string, number>>;
  readonly maxScore: number;
  readonly feedback: string;
  readonly gradedAt: string | null;
  readonly rubricScores: Readonly<Record<string, number>>;
  readonly quickComments: readonly string[];
  /** The rubric the teacher wrote for the work; empty where they wrote none. */
  readonly ownRubric: readonly RubricCriterionDef[];
  /** The set this belongs to is marked with RACE: every learner's work is marked by the same criteria. */
  readonly race?: boolean;
  readonly kept: KeptMark | null;
  /** The times it went back for changes, the first one first. */
  readonly returns: readonly ReturnedWork[];
  /** Every hand-in, the newest last and the same as the work above; none in the sample. */
  readonly attempts: readonly Attempt[];
  /** What the work shares with classmates'; absent where the teacher didn't ask for it. */
  readonly shared?: SharedWords;
  /** Absent where learners don't review each other's work. */
  readonly peer?: PeerReviewed;
}

export interface GradingViewModel {
  readonly assignments: readonly GradingAssignment[];
  readonly activeAssignment: GradingAssignment | null;
  readonly counts: { readonly toGrade: number; readonly graded: number; readonly total: number; readonly waiting?: number };
  readonly submissions: readonly GradingSubmission[];
  /** What a mark on the open set is called, highest first. */
  readonly bands?: readonly WorkBand[];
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

/** The rubric a piece of work is marked with; one already marked keeps the rubric it was marked under. */
export function rubricFor(sub: Pick<GradingSubmission, 'handIn' | 'rubricScores' | 'ownRubric' | 'race'> | null): readonly RubricCriterionDef[] {
  if (!sub || typeof sub.rubricScores.correctness === 'number') return RUBRIC_DEFS;
  if (typeof sub.rubricScores.relevance === 'number') return RACE_DEFS;
  if (sub.ownRubric.length > 0) return sub.ownRubric;
  return sub.handIn || sub.race ? RACE_DEFS : RUBRIC_DEFS;
}

/** Each criterion's marks. RACE shares them evenly, what is left over going one each to the first; the API reads them so too. */
export function criterionMaxes(maxScore: number, defs: readonly RubricCriterionDef[] = RUBRIC_DEFS): Record<string, number> {
  if (defs.some((d) => d.marks !== undefined)) return Object.fromEntries(defs.map((d) => [d.key, d.marks ?? 0]));
  const total = Math.max(1, Math.round(maxScore));
  if (defs === RACE_DEFS) {
    const each = Math.floor(total / defs.length);
    return Object.fromEntries(defs.map((d, i) => [d.key, each + (i < total % defs.length ? 1 : 0)]));
  }
  const rounded = defs.slice(0, -1).map((d) => [d.key, Math.round(total * d.weight)] as const);
  const used = rounded.reduce((sum, [, marks]) => sum + marks, 0);
  return Object.fromEntries([...rounded, [defs[defs.length - 1].key, Math.max(0, total - used)]]);
}

/** A mark shared out over the criteria: each takes its share, the later ones making up what rounding left out. */
function shareOut(target: number, maxScore: number, defs: readonly RubricCriterionDef[]): Record<string, number> {
  const maxes = criterionMaxes(maxScore, defs);
  const ratio = maxScore > 0 ? Math.min(1, Math.max(0, target / maxScore)) : 0;
  const last = defs.length - 1;
  const shared = defs.reduce<Record<string, number>>((marks, d, i) => {
    const left = Math.max(0, target - sumRubric(marks));
    return { ...marks, [d.key]: Math.min(maxes[d.key], i === last ? left : Math.min(left, Math.round(maxes[d.key] * ratio))) };
  }, {});
  // A rubric of many small criteria can round away more than its last one holds: the others with room take the rest.
  return defs.reduce<Record<string, number>>((marks, d) => {
    const more = Math.min(maxes[d.key] - marks[d.key], Math.max(0, target - sumRubric(marks)));
    return { ...marks, [d.key]: marks[d.key] + more };
  }, shared);
}

const hasRubricScores = (sub: Pick<GradingSubmission, 'rubricScores'>, defs: readonly RubricCriterionDef[]): boolean =>
  defs.slice(0, 2).every((d) => typeof sub.rubricScores[d.key] === 'number');

/** The marks held for these criteria, each within what its criterion carries. */
function marksOn(defs: readonly RubricCriterionDef[], maxScore: number, held: Readonly<Record<string, number>>): Record<string, number> {
  const maxes = criterionMaxes(maxScore, defs);
  return Object.fromEntries(defs.flatMap((d) => (typeof held[d.key] === 'number' ? [[d.key, Math.min(maxes[d.key], Math.max(0, held[d.key]))]] : [])));
}

/** The criteria still to be marked. A mark is held until there are none; a criterion that carries no marks is never waited for. */
export const leftToMark = (defs: readonly RubricCriterionDef[], maxes: Readonly<Record<string, number>>, rubric: Readonly<Record<string, number>>): readonly RubricCriterionDef[] =>
  defs.filter((d) => maxes[d.key] > 0 && rubric[d.key] === undefined);

/**
 * The marks the page opens this work with, by criterion: those the teacher gave, or a suggestion for them to keep or
 * change. A criterion with neither is left out: it is not marked yet, which is never the same as nothing out of ten.
 */
export function initialRubricFor(sub: GradingSubmission): Record<string, number> {
  const defs = rubricFor(sub);
  if (hasRubricScores(sub, defs)) {
    const maxes = criterionMaxes(sub.maxScore, defs);
    return Object.fromEntries(defs.map((d) => [d.key, Math.min(maxes[d.key], Math.max(0, sub.rubricScores[d.key] ?? 0))]));
  }
  const suggested = sub.score === null || sub.status === 'ai_scored' ? sub.suggestedMarks : undefined;
  const judged = marksOn(defs, sub.maxScore, suggested ?? {});
  if (Object.keys(judged).length > 0) return judged;
  const whole = sub.score ?? sub.suggestedScore;
  return whole === null ? {} : shareOut(whole, sub.maxScore, defs);
}

/** What the marking column opens with: the mark the teacher left unfinished, or else the one given or suggested. */
export function openingMark(sub: GradingSubmission): { rubric: Record<string, number>; feedback: string; quickComments: readonly string[]; reason: string } {
  const { kept } = sub;
  if (!kept) return { rubric: initialRubricFor(sub), feedback: sub.feedback, quickComments: sub.quickComments, reason: '' };
  const rubric =
    kept.score === null
      ? marksOn(rubricFor(sub), sub.maxScore, kept.rubricScores)
      : initialRubricFor({ ...sub, score: kept.score, rubricScores: kept.rubricScores, suggestedScore: null, suggestedMarks: undefined });
  return { rubric, feedback: kept.feedback, quickComments: kept.quickComments, reason: kept.reason };
}

/** The mark the learner has now, or null where they have none. */
export const sentMark = (sub: Pick<GradingSubmission, 'status' | 'score'>): number | null => (sub.status === 'graded' ? sub.score : null);

/** How late the work on the page came in, "" in time. */
export const lateNow = (sub: Pick<GradingSubmission, 'attempts'>): string => lateBy(sub.attempts.at(-1)?.lateSeconds ?? 0);

/** The answers a learner handed in before the ones on the page, the first one first. */
export const earlierAnswers = (sub: GradingSubmission): readonly ReturnedWork[] => sub.returns.filter((r) => r.cameBackAt !== null);

/** The return that has the work back with its learner now. */
export const withLearner = (sub: GradingSubmission): ReturnedWork | null => (sub.status === 'returned' ? (sub.returns.at(-1) ?? null) : null);

export const firstName = (name: string): string => name.trim().split(/\s+/)[0] || 'the learner';

export const sumRubric = (rubric: Readonly<Record<string, number>>): number => Object.values(rubric).reduce((sum, marks) => sum + marks, 0);

export interface OutcomeLevel {
  readonly id: number;
  readonly text: string;
  readonly criteria: readonly RubricCriterionDef[];
  readonly marks: number;
  readonly max: number;
  readonly level: Identifier;
  /** Every line on the outcome has its marks: until then it shows no level. */
  readonly marked: boolean;
}

/** What the marks given show on each learning outcome the rubric names; lines on one outcome are taken together. */
export function outcomeLevels(defs: readonly RubricCriterionDef[], rubric: Readonly<Record<string, number>>): OutcomeLevel[] {
  const ids = [...new Set(defs.flatMap((d) => (d.outcome && d.marks ? [d.outcome.id] : [])))];
  return ids.map((id) => {
    const criteria = defs.filter((d) => d.outcome?.id === id && d.marks);
    const marks = criteria.reduce((sum, d) => sum + (rubric[d.key] ?? 0), 0);
    const max = criteria.reduce((sum, d) => sum + (d.marks ?? 0), 0);
    return { id, text: criteria[0].outcome?.text ?? '', criteria, marks, max, level: identifierFor(marks, max), marked: criteria.every((d) => rubric[d.key] !== undefined) };
  });
}

/** The levels a mark is saved with, criterion by criterion, as the page showed them to the teacher. */
export const levelsToSave = (levels: readonly OutcomeLevel[]) =>
  Object.fromEntries(levels.flatMap((l) => l.criteria.map((c) => [c.key, IDENTIFIER_LEVEL[l.level.id]] as const)));

/** What stands where the band goes while work has no score. */
export const UNSCORED_BAND = { label: 'Not scored yet', tone: 'neutral' } as const;

/** What stands there while some of the work is marked and some is not. */
export const UNFINISHED_BAND = { label: 'Not finished', tone: 'neutral' } as const;

/** The sample's own words for a mark. Real work is worded by its class's scale, which the server sends (`bands`). */
export const SAMPLE_BANDS: readonly WorkBand[] = [
  { min: 85, label: 'A (Excellent)', level: 'Excellent', verdict: '', tone: 'good' },
  { min: 70, label: 'B (Good)', level: 'Good', verdict: '', tone: 'good' },
  { min: 55, label: 'C (Credit)', level: 'Credit', verdict: '', tone: 'warning' },
  { min: 0, label: 'D (Needs Support)', level: 'Needs Support', verdict: '', tone: 'danger' },
];

/** What a mark is called: the same words the learner reads beside it. */
export const gradeBand = (score: number, maxScore: number, bands: readonly WorkBand[] = SAMPLE_BANDS): Pick<WorkBand, 'label' | 'level' | 'tone'> =>
  bandFor(bands, score, maxScore) ?? { label: `${score}/${maxScore}`, level: '', tone: 'good' };

/** Where work stands as the paper says it: a mark kept but not saved is not the learner's yet. */
export const standingLabel = (sub: GradingSubmission): string => (sub.kept && sub.status !== 'returned' ? 'Not sent yet' : statusLabel(sub.status));

export function statusLabel(status: GradingStatus): string {
  if (status === 'returned') return 'Returned';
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
    if (filter === 'toGrade' && (s.status === 'graded' || s.status === 'returned')) return false;
    if (filter === 'graded' && s.status !== 'graded') return false;
    if (!q) return true;
    return (
      s.studentName.toLowerCase().includes(q) ||
      s.studentEmail.toLowerCase().includes(q) ||
      s.filename.toLowerCase().includes(q)
    );
  });
}

type Answers = Pick<components['schemas']['TeacherGradingPage']['submissions'][number], 'solution' | 'final_answer' | 'graph' | 'code' | 'code_language' | 'files'>;

export function handInOf(s: Answers): HandIn | null {
  if (!s.solution && !s.final_answer && !s.code && s.files.length === 0) return null;
  return {
    solution: s.solution,
    finalAnswer: s.final_answer,
    graph: s.graph,
    code: s.code,
    codeLanguage: s.code_language,
    files: s.files.map((f) => ({ key: f.key, name: f.name, kind: f.kind, sizeBytes: f.size_bytes, path: f.path, addedAt: f.added_at })),
  };
}

/** The rubric the teacher wrote for the assignment on the page, criterion by criterion with its marks. */
function ownRubricOf(active: components['schemas']['TeacherGradingPage']['active_assignment']): readonly RubricCriterionDef[] {
  const lines = active?.rubric ?? [];
  const total = lines.reduce((sum, l) => sum + l.max_marks, 0);
  return lines.map((l) => ({ key: l.key, title: l.name, description: l.description, weight: total > 0 ? l.max_marks / total : 0, marks: l.max_marks, ...(l.outcome_id === null ? {} : { outcome: { id: l.outcome_id, text: l.outcome } }) }));
}

/** A ready suggestion's marks by criterion, leaving out any it could not judge. */
function suggestedMarksOf(suggestion: components['schemas']['MarkingSuggestion'] | null): Record<string, number> {
  return Object.fromEntries((suggestion?.suggestion?.criteria ?? []).flatMap((c) => (c.marks === null ? [] : [[c.key, c.marks]])));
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
    isPaper: a.paper !== null,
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
        isPaper: data.active_assignment.paper !== null,
      }
    : null;
  const ownRubric = ownRubricOf(data.active_assignment);
  // One answer from the Assignment Workspace, or one marked with RACE, sets the criteria for everyone's.
  const race = data.submissions.some((s) => handInOf(s) !== null || typeof s.rubric_scores?.relevance === 'number');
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
    handIn: handInOf(s),
    steps: s.steps.map((st) => ({
      question: st.question,
      working: st.working,
      answer: st.answer,
      highlight: st.highlight,
    })),
    score: s.score ?? null,
    suggestedScore: s.suggested_score ?? null,
    suggestedMarks: suggestedMarksOf(s.suggestion),
    maxScore: s.max_score,
    feedback: s.feedback,
    gradedAt: s.graded_at ?? null,
    rubricScores: s.rubric_scores ?? {},
    quickComments: s.quick_comments ?? [],
    ownRubric,
    race,
    kept: s.draft ? { score: s.draft.score ?? null, feedback: s.draft.feedback, rubricScores: s.draft.rubric_scores, quickComments: s.draft.quick_comments, reason: s.draft.reason } : null,
    returns: s.returns.map((r) => ({ id: r.id, note: r.note, handInBy: r.hand_in_by, returnedAt: r.returned_at, handedInAt: r.handed_in_at, cameBackAt: r.came_back_at, answerText: r.answer_text, handIn: handInOf(r) })),
    attempts: s.attempts.map((a) => ({ number: a.number, handedInAt: a.handed_in_at, lateSeconds: a.late_seconds, understanding: a.understanding, plan: a.plan, answerText: a.answer_text, handIn: handInOf(a) })),
    peer: data.active_assignment?.peer_review ? { given: s.reviews_given, reviews: s.peer_reviews } : undefined,
    shared: s.originality ? { compared: s.originality.compared, matches: s.originality.matches.map((m) => ({ submissionId: m.submission_id, studentName: m.student_name, percent: m.percent, passages: m.passages })) } : undefined,
  }));
  return {
    assignments,
    activeAssignment,
    counts: {
      toGrade: data.counts.to_grade,
      graded: data.counts.graded,
      total: data.counts.total,
      waiting: data.counts.waiting,
    },
    submissions,
    bands: data.active_assignment?.bands,
  };
}

/** The sample as the grader shows it; dueAt is the board's date for the set, where the board is drawn beside it. */
export function fromMock(g: SpeedGrader, dueAt: string = g.dueAt): GradingViewModel {
  const activeAssignment: GradingAssignment = {
    id: 1,
    title: g.title,
    instructions: g.prompt,
    maxScore: 100,
    dueAt,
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
      handIn: null,
      answerText: `Completed all 3 quadratic problems (${s.filename}).`,
      steps: g.steps,
      score: s.score,
      suggestedScore: status === 'ai_scored' ? s.score : null,
      maxScore: s.maxScore,
      feedback: status === 'graded' ? 'Solid factorisation on Q1 and Q2. Double-check Q3 sign.' : '',
      gradedAt: status === 'graded' ? '2026-10-28T12:00:00Z' : null,
      // The design draws the paper waiting for review part-scored; that is the sample's own figure.
      rubricScores: s.score === null ? shareOut(Math.round(s.maxScore * SAMPLE_STARTING_SHARE), s.maxScore, RUBRIC_DEFS) : {},
      quickComments: status === 'graded' ? ['Great effort!'] : [],
      ownRubric: [],
      kept: null,
      returns: [],
      attempts: [],
    };
  });
  const graded = submissions.filter((s) => s.status === 'graded').length;
  const others: GradingAssignment[] = g.alsoWaiting.map((w, i) => ({
    id: i + 2,
    title: w.title,
    instructions: '',
    maxScore: 100,
    dueAt: null,
    totalSubmissions: w.submitted,
    gradedCount: w.graded,
  }));
  return {
    assignments: [activeAssignment, ...others],
    activeAssignment,
    counts: { toGrade: submissions.length - graded, graded, total: submissions.length },
    submissions,
  };
}
