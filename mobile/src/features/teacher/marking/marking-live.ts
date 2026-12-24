/**
 * The marking workspace on real data: the class's submissions for an activity
 * (GET /api/v1/activities/{id}/submissions/) and one learner's work (GET /api/v1/activities/attempts/{id}/) in the
 * shape the design draws, and what the page's controls send back. Nothing here is sample data. The server says where
 * each learner's work stands and names the lines of the working; the app works neither out.
 */
import type { Picture } from '@/components/picture';
import type { components } from '@/lib/api/schema';

import {
  type AssessInput,
  type AssessmentView,
  CORRECTION_REASONS,
  type CorrectionInput,
  type FollowUp,
  type FollowUpStatus,
  type LearnerWork,
  levelLabel,
  type MarkingStatus,
  type MarkingView,
  type QueueRow,
  type SubmissionView,
  type WorkingLine,
} from './marking-page';

export type ApiQueue = components['schemas']['ActivityClassQueue'];
export type ApiAttempt = components['schemas']['StaffActivityAttempt'];
type ApiActivity = ApiQueue['activity'];
type ApiFollowUp = ApiAttempt['follow_ups'][number];
type AssessmentBody = components['schemas']['ActivityAssessmentInput'];
type CorrectionBody = components['schemas']['ActivityCorrectionInput'];
type CorrectionKind = NonNullable<CorrectionBody['kind']>;

const KINDS: Readonly<Record<string, string>> = { integration: 'Activity of Integration', project: 'Project', practical: 'Practical' };

const STANDINGS: readonly MarkingStatus[] = ['not_handed_in', 'missing', 'awaiting', 'resubmitted', 'returned', 'assessed', 'follow_up'];

/** The design's reasons for a correction, in its order, as the kinds the API names. */
const CORRECTION_KINDS: readonly CorrectionKind[] = ['marking_error', 'total_miscalculated', 'valid_alternative', 'rubric_interpretation', 'missing_evidence', 'moderation', 'competency_level', 'other'];

const picture = (base: string, path: string | null | undefined): Picture | null => (path ? { uri: `${base}${path}` } : null);

/** The day of a time the server sent, as the server wrote it (the school's day). */
const dayOf = (time: string | null | undefined): string | null => (time ? time.slice(0, 10) : null);

/** The workspace marks an Activity of Integration whose every criterion carries marks; other work keeps its own screen. */
export function markingFits(activity: Pick<ApiActivity, 'kind' | 'total_marks'>): boolean {
  return activity.kind === 'integration' && activity.total_marks !== null && activity.total_marks !== undefined;
}

/** The class's learners with where each one's work stands. A standing the app does not know is work waiting, never marked. */
export function queueOf(queue: ApiQueue, base: string): QueueRow[] {
  const max = queue.activity.total_marks ?? 0;
  return queue.results.map((r) => ({
    id: String(r.learner),
    name: r.name,
    face: picture(base, r.photo),
    status: STANDINGS.includes(r.status as MarkingStatus) ? (r.status as MarkingStatus) : 'awaiting',
    score: r.score ?? null,
    max,
    submitted: dayOf(r.submitted_at),
  }));
}

function classLabelOf(queue: ApiQueue): string {
  const classes = new Set(queue.results.map((r) => r.class_id));
  const level = queue.activity.class_name;
  if (classes.size === 0) return level;
  return classes.size === 1 ? `${level} · ${queue.results[0].class_name}` : `${level} · ${classes.size} classes`;
}

function linesOf(attempt: ApiAttempt): WorkingLine[] {
  const tasks = attempt.activity.tasks;
  return attempt.working.map((l) => {
    const task = l.task ?? null;
    const name = task === null ? 'Answer' : `Task ${task + 1}`;
    const heading = l.line > 0 ? '' : task === null ? name : `${name}: ${tasks[task] ?? ''}`.replace(/: $/, '');
    return { id: `${l.part}:${l.line}`, heading, label: `${name}, line ${l.line + 1}`, text: l.text, highlighted: l.highlighted, mark: l.mark ?? null, comments: l.comments.map((c) => c.text) };
  });
}

function partTwoOf(attempt: ApiAttempt): SubmissionView['partTwo'] {
  const part = attempt.activity.second_part;
  if (!part || !attempt.second_handed_in_at) return null;
  const questions = part.detail?.questions ?? [];
  const answers = attempt.second_answers ?? [];
  if (questions.length === 0) return { change: part.prompt, answers: [{ prompt: part.prompt, answer: attempt.second_response }] };
  return {
    change: part.detail?.intro || part.prompt,
    answers: questions.map((q, i) => {
      const a = answers[i];
      const figures = q.fields.map((f) => `${f.label}: ${a?.figures[f.key] ?? ''}`).join('\n');
      const said = [a?.choice, a?.text].filter(Boolean).join('. ');
      return { prompt: q.prompt, answer: q.kind === 'figures' ? figures : said };
    }),
  };
}

function submissionOf(attempt: ApiAttempt): SubmissionView {
  const work = attempt.work;
  return {
    attempt: attempt.submissions,
    understanding: { question: '', answer: work ? [work.understand.task, work.understand.information].filter(Boolean).join('\n\n') : attempt.understanding },
    plan: { strategy: work ? work.plan.strategies.join(', ') : '', why: work ? work.plan.why : attempt.plan, prediction: work?.plan.prediction ?? '', changes: work?.solve.changes.length ?? 0, conclusion: '' },
    // The learner's own table has no record: the working is the lines the server names.
    working: { table: null, lines: linesOf(attempt), notebook: '' },
    reflection: { prompt: '', answer: work?.reflect.sense ?? '', assumptions: work?.reflect.assumptions ?? '' },
    partTwo: partTwoOf(attempt),
    // Files on the work are not kept yet.
    evidence: [],
  };
}

/** The assessment that stands, criterion by criterion in the rubric's order; null for work returned or still to mark. */
function assessmentOf(attempt: ApiAttempt): AssessmentView | null {
  const a = attempt.assessment;
  if (attempt.status !== 'assessed' || !a || a.outcome !== 'assessed') return null;
  return {
    version: Math.max(1, attempt.assessments.filter((x) => x.outcome === 'assessed').length),
    released: true,
    aiReviewed: false,
    criteria: attempt.activity.rubric.criteria.map((c) => {
      const given = a.criteria.find((r) => r.criterion_id === c.id);
      return { name: c.name, max: c.max_marks ?? 0, marks: given?.marks ?? null, suggested: null, level: given?.level ?? null, outcome: c.competency };
    }),
    feedback: a.feedback,
    assessedBy: a.assessor_name,
    observations: null,
  };
}

/** Where a follow-up stands, in the design's words for it. */
export function followUpStatus(f: ApiFollowUp): FollowUpStatus {
  switch (f.status) {
    case 'open':
      return f.attempt_id ? 'in_progress' : 'scheduled';
    case 'completed':
    case 'completed_late':
      return f.result ? 'assessed' : 'submitted';
    case 'missed':
      return 'overdue';
    case 'cancelled':
      return 'cancelled';
    default:
      return 'scheduled';
  }
}

const followUpOf = (f: ApiFollowUp): FollowUp => ({ id: String(f.id), title: f.activity.title, kind: 'Independent reassessment', due: dayOf(f.due_at) ?? '', status: followUpStatus(f) });

/** The open learner's work. `attempt` is null for a learner who has handed nothing in, and while the work loads. */
export function workOf(row: QueueRow, attempt: ApiAttempt | null): LearnerWork {
  if (!attempt) return { row, submission: null, assessment: null, competencies: [], skills: [], independence: null, followUps: [], plan: null, improvement: null, decision: '', history: [] };
  const assessment = assessmentOf(attempt);
  const seen = new Set<string>();
  const competencies = (assessment?.criteria ?? [])
    .filter((c) => c.outcome !== '' && c.level !== null)
    .map((c) => ({ outcome: c.outcome, level: levelLabel(c.level) }))
    .filter((c) => !seen.has(`${c.outcome}|${c.level}`) && seen.add(`${c.outcome}|${c.level}`));
  return {
    row,
    submission: submissionOf(attempt),
    assessment,
    competencies,
    skills: [],
    independence: null,
    followUps: attempt.follow_ups.map(followUpOf),
    plan: null,
    improvement: null,
    decision: '',
    history: [],
  };
}

/** The whole page: the activity's head, the marking guide, the queue and the open learner's work. */
export function viewOf(queue: ApiQueue, openLearner: string | null, attempt: ApiAttempt | null, base: string): MarkingView {
  const a = queue.activity;
  const rows = queueOf(queue, base);
  const row = rows.find((r) => r.id === openLearner) ?? null;
  return {
    id: String(a.id),
    title: a.title,
    classLabel: classLabelOf(queue),
    subject: a.subject_name,
    topic: a.topics.map((t) => t.name).join(', '),
    kind: KINDS[a.kind] ?? a.kind,
    marks: a.total_marks ?? 0,
    mode: 'Individual',
    guidance: '',
    art: picture(base, a.hero_picture),
    guide: a.rubric.criteria.map((c) => ({ name: c.name, marks: c.max_marks ?? 0, look: c.evidence, outcome: c.competency })),
    queue: rows,
    open: row ? workOf(row, attempt && String(attempt.learner) === row.id ? attempt : null) : null,
  };
}

/**
 * What marking or returning sends. Work returned carries the level on each criterion and no marks: marks belong to
 * the assessment that stands once the work comes back.
 */
export function assessmentBody(attempt: ApiAttempt, input: AssessInput): AssessmentBody {
  return {
    outcome: input.outcome,
    feedback: input.feedback,
    criteria: attempt.activity.rubric.criteria.map((c, i) => ({ criterion_id: c.id, level: input.levels[i], marks: input.outcome === 'assessed' ? input.marks[i] : null, comment: '' })),
  };
}

/** What a correction sends: its kind and explanation with every criterion's corrected marks and level. The feedback and each criterion's comment stand. */
export function correctionBody(attempt: ApiAttempt, input: CorrectionInput): CorrectionBody {
  const standing = attempt.assessment;
  const at = CORRECTION_REASONS.indexOf(input.reason);
  return {
    kind: at >= 0 ? CORRECTION_KINDS[at] : 'other',
    reason: input.explanation,
    feedback: standing?.feedback ?? '',
    criteria: attempt.activity.rubric.criteria.map((c, i) => ({ criterion_id: c.id, level: input.levels[i], marks: input.marks[i], comment: standing?.criteria.find((r) => r.criterion_id === c.id)?.comment ?? '' })),
  };
}

/** A line's id as the page keeps it ("solve.3:12"), as the part and line the server names; null for anything else. */
export function lineRef(id: string): { part: string; line: number } | null {
  const match = /^(response|solve\.\d{1,2}):(\d{1,3})$/.exec(id);
  return match ? { part: match[1], line: Number(match[2]) } : null;
}
