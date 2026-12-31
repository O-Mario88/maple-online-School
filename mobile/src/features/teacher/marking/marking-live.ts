/**
 * The marking workspace on real data: the class's submissions for an activity
 * (GET /api/v1/activities/{id}/submissions/) and one learner's work (GET /api/v1/activities/attempts/{id}/) in the
 * shape the design draws, and what the page's controls send back. Nothing here is sample data. The server says where
 * each learner's work stands and names the lines of the working; the app works neither out.
 */
import type { Picture } from '@/components/picture';
import { STRATEGIES } from '@/features/learner/activity/activity-page';
import { sizeText } from '@/features/learner/work/workspace';
import type { components } from '@/lib/api/schema';
import { schoolDay } from '@/lib/format/dates';

import {
  type AssessInput,
  type AssessmentView,
  cancelRule,
  CORRECTION_REASONS,
  type CorrectionInput,
  FOLLOW_UP_KINDS,
  FOLLOW_UP_NOTICES,
  type FollowUp,
  type FollowUpInput,
  type FollowUpPlanView,
  type FollowUpStatus,
  type HistoryEvent,
  type ImprovementView,
  INDEPENDENCE_DIMENSIONS,
  type IndependenceView,
  type LearnerWork,
  levelLabel,
  type MarkingStatus,
  type MarkingView,
  type QueueRow,
  REASSESSMENT_KIND,
  TEACHER_DECISIONS,
  type SubmissionView,
  type WorkingLine,
} from './marking-page';
import { seenAt, suggestionUse } from './suggestion';

export type ApiQueue = components['schemas']['ActivityClassQueue'];
export type ApiAttempt = components['schemas']['StaffActivityAttempt'];
type ApiActivity = ApiQueue['activity'];
type ApiFollowUp = ApiAttempt['follow_ups'][number];
type AssessmentBody = components['schemas']['ActivityAssessmentInput'];
type CorrectionBody = components['schemas']['ActivityCorrectionInput'];
type CorrectionKind = NonNullable<CorrectionBody['kind']>;
export type ApiPlanView = components['schemas']['ActivityFollowUpPlanView'];
type ApiPlan = components['schemas']['ActivityFollowUpPlan'];
export type PlanBody = components['schemas']['ActivityFollowUpPlanInput'];
type PlanKind = NonNullable<PlanBody['kinds']>[number];
type PlanNotice = NonNullable<PlanBody['notices']>[number];
type ApiEvent = ApiAttempt['history'][number];
export type ApiIndependence = components['schemas']['ActivityIndependence'];
type ApiOutcome = ApiIndependence['outcomes'][number];
type ApiMeasure = components['schemas']['IndependenceMeasure'];

const KINDS: Readonly<Record<string, string>> = { integration: 'Activity of Integration', project: 'Project', practical: 'Practical' };

const STANDINGS: readonly MarkingStatus[] = ['not_handed_in', 'missing', 'awaiting', 'resubmitted', 'ai_ready', 'returned', 'assessed', 'follow_up'];

/** The design's reasons for a correction, in its order, as the kinds the API names. */
const CORRECTION_KINDS: readonly CorrectionKind[] = ['marking_error', 'total_miscalculated', 'valid_alternative', 'rubric_interpretation', 'missing_evidence', 'moderation', 'competency_level', 'other'];

const picture = (base: string, path: string | null | undefined): Picture | null => (path ? { uri: `${base}${path}` } : null);

/** The day of a time the server sent, as the server wrote it (the school's day). */
const dayOf = (time: string | null | undefined): string | null => (time ? time.slice(0, 10) : null);

/** The workspace marks an Activity of Integration whose every criterion carries marks; other work keeps its own screen. */
export function markingFits(activity: Pick<ApiActivity, 'kind' | 'total_marks'>): boolean {
  return activity.kind === 'integration' && activity.total_marks !== null && activity.total_marks !== undefined;
}

/** The workspace's address for one activity's submissions, on one learner's work where it names them. */
export function markingPath(activity: number, learner?: number): string {
  return `/teach/grading/activity/${activity}${learner === undefined ? '' : `?learner=${learner}`}`;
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

/** The class as the head names it: the stream where every learner is in the one stream, else the level and the subject's class. */
function classLabelOf(queue: ApiQueue): string {
  const streams = new Set(queue.results.map((r) => r.stream));
  const [stream] = streams;
  if (streams.size === 1 && stream) return stream;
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

/** "task:2" as the marking page names it, "Task 2". */
function boxName(place: string): string {
  const [box, number] = place.split(':');
  if (box === 'task') return `Task ${number}`;
  return box === 'part2' ? `Part 2, question ${number}` : 'What information matters';
}

function evidenceOf(f: ApiAttempt['files'][number]): SubmissionView['evidence'][number] {
  return { id: String(f.id), kind: f.content_type.startsWith('image/') ? 'image' : 'doc', title: f.name, meta: `${boxName(f.place)} · ${sizeText(f.size_bytes)}`, path: f.path };
}

function submissionOf(attempt: ApiAttempt): SubmissionView {
  const work = attempt.work;
  return {
    attempt: attempt.submissions,
    understanding: { question: '', answer: work ? [work.understand.task, work.understand.information].filter(Boolean).join('\n\n') : attempt.understanding },
    plan: { strategy: work ? work.plan.strategies.map((key) => STRATEGIES.find((s) => s.key === key)?.label ?? key).join(', ') : '', why: work ? work.plan.why : attempt.plan, steps: work?.plan.steps ?? [], prediction: work?.plan.prediction ?? '', changes: work?.solve.changes.length ?? 0, conclusion: '' },
    // The learner's own table has no record: the working is the lines the server names.
    working: { table: null, lines: linesOf(attempt), notebook: '' },
    reflection: { prompt: '', answer: work?.reflect.sense ?? '', assumptions: work?.reflect.assumptions ?? '' },
    partTwo: partTwoOf(attempt),
    evidence: attempt.files.map(evidenceOf),
  };
}

/** The assessment that stands, criterion by criterion in the rubric's order; null for work returned or still to mark. */
/**
 * The records that read an activity's assessment today, in the design's names for them: a correction replaces the
 * competency evidence, sends the corrected result to the analytics, and is what a follow-up is then read beside;
 * the learner's and the parent's progress read that evidence. The gradebook, subject performance, term totals, the
 * Skill Tree and recommendations do not read an activity's marks yet, so the page does not say they are recalculated.
 */
const RECALCULATED: readonly string[] = ['Competency evidence', 'Python learning analytics', 'Existing follow-up activities', 'Learner progress report', 'Parent progress report'];

/** The suggestion ready for the work, by the rubric's criteria in order; null where there is none to show. */
function suggestedOf(attempt: ApiAttempt): { readonly marks: readonly (number | null)[]; readonly observations: NonNullable<AssessmentView['observations']> } | null {
  const s = attempt.suggestion?.suggestion;
  if (!s) return null;
  return {
    marks: attempt.activity.rubric.criteria.map((_, i) => s.criteria.find((c) => c.key === `c${i + 1}`)?.marks ?? null),
    observations: { strengths: s.strengths.map(seenAt), difficulties: s.difficulties.map(seenAt), interventions: s.interventions, checks: s.checks },
  };
}

/** Work still to mark with a suggestion ready: the suggestion stands beside empty boxes, and nothing is marked. */
function suggestedView(attempt: ApiAttempt): AssessmentView | null {
  const s = suggestedOf(attempt);
  if (attempt.status !== 'submitted' || !s) return null;
  return {
    version: 0,
    released: false,
    aiReviewed: false,
    criteria: attempt.activity.rubric.criteria.map((c, i) => ({ name: c.name, max: c.max_marks ?? 0, marks: null, suggested: s.marks[i], level: null, outcome: c.competency })),
    feedback: '',
    assessedBy: '',
    observations: s.observations,
  };
}

function assessmentOf(attempt: ApiAttempt): AssessmentView | null {
  const a = attempt.assessment;
  if (attempt.status !== 'assessed' || !a || a.outcome !== 'assessed') return suggestedView(attempt);
  return {
    version: Math.max(1, attempt.assessments.filter((x) => x.outcome === 'assessed').length),
    released: true,
    aiReviewed: ['accepted', 'amended'].includes(attempt.suggestion?.decision ?? ''),
    criteria: attempt.activity.rubric.criteria.map((c) => {
      const given = a.criteria.find((r) => r.criterion_id === c.id);
      return { name: c.name, max: c.max_marks ?? 0, marks: given?.marks ?? null, suggested: null, level: given?.level ?? null, outcome: c.competency };
    }),
    feedback: a.feedback,
    assessedBy: a.assessor_name,
    observations: null,
    affected: RECALCULATED,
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

/** A follow-up scheduled on its own. Its day is the day the task opens, as a plan's reassessment day is: moving it moves that day. */
const followUpOf = (f: ApiFollowUp): FollowUp => ({ id: String(f.id), title: f.activity.title, kind: REASSESSMENT_KIND, due: schoolDay(f.opens_at), status: followUpStatus(f) });

/** The design's kinds of follow-up, in its order (FOLLOW_UP_KINDS), as the API names them. */
const PLAN_KINDS: readonly PlanKind[] = ['video_lesson', 'recorded_lesson', 'book', 'exercise', 'assignment', 'past_paper', 'practical', 'study_squad', 'individual_tutoring', 'oral_assessment', 'independent_reassessment', 'retention_assessment', 'real_life_challenge'];

/** The design's notices, by the key the page keeps them under, as the API names them. */
const NOTICES: Readonly<Record<string, PlanNotice>> = { learner: 'notify_learner', calendar: 'learner_calendar', plan: 'learning_plan', queue: 'teacher_queue', parent: 'notify_parent', squad: 'squad_session' };

/** What each thing a plan offers or lists is called on the page. */
const ITEM_KINDS: Readonly<Record<string, string>> = { video: 'Video lesson', book: 'Book or textbook', exercise: 'Exercise', squad: 'Study Squad', task: REASSESSMENT_KIND, retention: 'Retention assessment' };

const PLAN_ITEM = 'plan:';

/** The name a row of the Follow-up card has in the plan that set it; null for a follow-up scheduled on its own. */
export function planRef(id: string): string | null {
  return id.startsWith(PLAN_ITEM) ? id.slice(PLAN_ITEM.length) : null;
}

/** A plan with nothing chosen for the teacher: the notices the design starts with, and compulsory, as it draws. */
const BLANK_PLAN: FollowUpInput = { intervention: '', kinds: [], priority: 'Normal', resources: [], start: '', deadline: '', reassessment: '', retention: '', compulsory: true, criteria: [], toLearner: '', toParent: '', notify: FOLLOW_UP_NOTICES.filter((n) => n.on).map((n) => n.key) };

/** A draft the server keeps, in the words the page uses for kinds, priority and notices. */
function keptOf(draft: ApiPlan): FollowUpInput {
  const noticeKeys = Object.keys(NOTICES);
  return {
    intervention: draft.intervention ?? '',
    kinds: (draft.kinds ?? []).flatMap((k) => FOLLOW_UP_KINDS[PLAN_KINDS.indexOf(k)]?.kind ?? []),
    priority: draft.priority === 'high' ? 'High' : 'Normal',
    resources: draft.resources ?? [],
    start: draft.starts_on ?? '',
    deadline: draft.due_on ?? '',
    reassessment: draft.reassess_on ?? '',
    retention: draft.retention_on ?? '',
    compulsory: draft.compulsory ?? true,
    criteria: draft.success_criteria ?? [],
    toLearner: draft.learner_message ?? '',
    toParent: draft.parent_guidance ?? '',
    notify: (draft.notices ?? []).flatMap((n) => noticeKeys.find((key) => NOTICES[key] === n) ?? []),
  };
}

/** The draft among what the server answered; a plan already scheduled is not one to write over. */
const draftOf = (view: ApiPlanView): ApiPlan | null => (view.plan?.status === 'draft' ? view.plan : null);

/** The outcome the work fell short on; none where every outcome assessed was shown, since that is no gap (audit A09). */
const missedOf = (view: ApiPlanView): ApiPlanView['gap']['outcome'] => (view.gap.outcome?.level === 'demonstrating' ? null : view.gap.outcome);

/** What the gap is about: the draft's own words, else the outcome assessed lowest, else the activity's first topic. */
const subtopicOf = (view: ApiPlanView): string => draftOf(view)?.subtopic || missedOf(view)?.description || view.gap.topics[0] || '';

/**
 * The gap and what fits it, as the Schedule follow-up drawer draws them. Nothing is chosen for the teacher: the
 * drawer opens on the draft the server keeps, or clean. No record names the difficulty yet, so it shows as a dash.
 */
export function planOf(view: ApiPlanView): FollowUpPlanView {
  const draft = draftOf(view);
  const kept = draft ? keptOf(draft) : BLANK_PLAN;
  const outcome = missedOf(view);
  return {
    gap: { subtopic: subtopicOf(view), competency: outcome ? levelLabel(outcome.level) : '–', difficulty: draft?.difficulty || '–', intervention: kept.intervention },
    resources: view.candidates.map((c) => ({ id: c.ref, title: c.title, kind: ITEM_KINDS[c.kind] ?? c.kind, minutes: c.minutes ?? 0, why: c.why })),
    schedule: { start: kept.start, deadline: kept.deadline, reassessment: kept.reassessment, retention: kept.retention },
    criteria: kept.criteria,
    toLearner: kept.toLearner,
    toParent: kept.toParent,
    kept,
  };
}

const dayOrNone = (day: string): string | null => (day === '' ? null : day);

/** What keeping or scheduling a plan sends. The gap's subtopic and difficulty are the draft's, which the drawer does not edit. */
export function planBody(input: FollowUpInput, view: ApiPlanView): PlanBody {
  return {
    subtopic: subtopicOf(view),
    difficulty: draftOf(view)?.difficulty ?? '',
    intervention: input.intervention.trim(),
    kinds: input.kinds.flatMap((label) => PLAN_KINDS[FOLLOW_UP_KINDS.findIndex((k) => k.kind === label)] ?? []),
    priority: input.priority === 'High' ? 'high' : 'normal',
    compulsory: input.compulsory,
    resources: [...input.resources],
    starts_on: dayOrNone(input.start),
    due_on: dayOrNone(input.deadline),
    reassess_on: dayOrNone(input.reassessment),
    retention_on: dayOrNone(input.retention),
    success_criteria: input.criteria.map((c) => c.trim()).filter(Boolean),
    learner_message: input.toLearner.trim(),
    parent_guidance: input.toParent.trim(),
    notices: input.notify.flatMap((key) => NOTICES[key] ?? []),
  };
}

const SQUAD_REF = 'squad:';

/** The squad a plan's session is for, where the teacher asks for one: a squad the plan sets, else the learner's own. */
export function sessionSquad(input: FollowUpInput, view: ApiPlanView): string | null {
  if (!input.notify.includes('squad')) return null;
  const ref = input.resources.find((r) => r.startsWith(SQUAD_REF)) ?? view.candidates.find((c) => c.kind === 'squad')?.ref;
  return ref?.slice(SQUAD_REF.length) ?? null;
}

/**
 * The follow-ups the plan shown does not list: those scheduled on their own, and a check an earlier plan left waiting
 * for its later day.
 */
export function followUpsAlone(attempt: ApiAttempt): ApiFollowUp[] {
  const plan = attempt.follow_up_plan;
  const items = plan && plan.status !== 'draft' ? plan.items : [];
  const listed = (f: ApiFollowUp) => items.some((i) => i.ref === `task:${f.activity.id}` || (i.ref === 'retention' && f.purpose === 'retention'));
  return attempt.follow_ups.filter((f) => !f.planned || (!listed(f) && cancelRule(followUpStatus(f)).can));
}

/**
 * The Follow-up card's rows: each item of the plan that was scheduled, by day, as the server says it stands, then any
 * follow-up scheduled on its own. A draft has reached nobody, so it lists nothing.
 */
function followUpsOf(attempt: ApiAttempt): FollowUp[] {
  const plan = attempt.follow_up_plan;
  const items = plan && plan.status !== 'draft' ? [...plan.items].sort((a, b) => a.on.localeCompare(b.on)) : [];
  return [
    ...items.map((i) => ({ id: `${PLAN_ITEM}${i.ref}`, title: i.title, kind: ITEM_KINDS[i.kind] ?? i.kind, due: i.on, status: i.status, resource: i.ref })),
    ...followUpsAlone(attempt).map(followUpOf),
  ];
}

/** The server's name for each decision, in the order the design lists them (TEACHER_DECISIONS). */
const DECISION_CODES = ['confirm_proficiency', 'schedule_retention', 'continue_intervention', 'assign_advanced', 'individual_support', 'request_evidence'] as const;
export type DecisionCode = (typeof DECISION_CODES)[number];

const decisionLabel = (code: string): string => TEACHER_DECISIONS[DECISION_CODES.indexOf(code as DecisionCode)] ?? '';

/** What the server calls the decision a button names. */
export function decisionCode(label: string): DecisionCode {
  const code = DECISION_CODES[TEACHER_DECISIONS.indexOf(label)];
  if (!code) throw new Error('Choose one of the decisions.');
  return code;
}

/** The follow-up the improvement results are read from: the newest one compared with the first work. */
export function improvementFollowUp(attempt: ApiAttempt): ApiFollowUp | null {
  return [...attempt.follow_ups].reverse().find((f) => f.status !== 'cancelled' && f.comparison !== null) ?? null;
}

const DONE_WITH: Readonly<Record<string, string>> = { guided: 'with guidance', independent: 'independently', exam: 'under exam conditions', unknown: 'with support that was not recorded', group: 'in a group' };

/**
 * The follow-up beside the first work: each criterion both rubrics name, and overall. The support each was done
 * with is always said, because the two are like for like only where it was alike. Nothing writes an intervention
 * summary yet, so there is none.
 */
function improvementOf(attempt: ApiAttempt): ImprovementView | null {
  const seen = improvementFollowUp(attempt)?.comparison;
  if (!seen) return null;
  const first = DONE_WITH[seen.first.support] ?? DONE_WITH.unknown;
  const after = DONE_WITH[seen.follow_up.support] ?? DONE_WITH.unknown;
  const alike = seen.first.support === seen.follow_up.support && seen.first.support !== 'unknown';
  return {
    rows: seen.criteria.map((c) => ({ name: c.name, original: c.first_percent, followUp: c.follow_up_percent })),
    overall: { original: seen.first.percent, followUp: seen.follow_up.percent },
    summary: '',
    conditions: alike ? `Both were done ${first}.` : `The support differed: the first work was done ${first}, the follow-up ${after}. Read the change with that in mind.`,
  };
}

const scored = (words: string, e: ApiEvent): string => (e.score === null || e.max === null ? words : `${words} — ${e.score}/${e.max}`);

/** What each thing that happened to the work is called in the History tab; one the app does not know is left out. */
const EVENTS: Readonly<Record<string, (e: ApiEvent) => string>> = {
  submitted: () => 'Assignment submitted',
  resubmitted: () => 'Assignment resubmitted',
  suggested: () => 'AI marking suggestion generated',
  second_part: () => 'Part 2 submitted',
  returned: () => 'Returned for improvement',
  assessed: (e) => scored('Assessment confirmed', e),
  corrected: (e) => scored('Assessment corrected', e),
  plan_scheduled: () => 'Follow-up assigned',
  plan_cancelled: () => 'Follow-up plan cancelled',
  follow_up_scheduled: () => `${REASSESSMENT_KIND} scheduled`,
  follow_up_cancelled: () => `${REASSESSMENT_KIND} cancelled`,
  study_done: (e) => `${e.title} completed`,
  study_cancelled: (e) => `${e.title} cancelled`,
  follow_up_completed: () => `${REASSESSMENT_KIND} completed`,
  follow_up_assessed: (e) => scored('Reassessment marked', e),
  follow_up_decided: (e) => `Decision: ${decisionLabel(e.title)}`,
};

/** The work's history from the records, oldest first as the server sends it, on the school's day. */
function historyOf(attempt: ApiAttempt): HistoryEvent[] {
  return attempt.history.flatMap((e) => {
    const words = EVENTS[e.kind];
    return words ? [{ date: schoolDay(e.at), event: words(e), by: e.by || 'Maple' }] : [];
  });
}

const LEVEL_ORDER: readonly string[] = ['further_practice', 'developing', 'demonstrating'];

/**
 * The outcome the independence card is about: the one the assessment that stands has lowest, which is the learning
 * gap a follow-up is planned from; the rubric's first for work not yet assessed.
 */
function gapOutcome(outcomes: readonly ApiOutcome[], attempt: ApiAttempt): ApiOutcome | null {
  const given = attempt.status === 'assessed' ? (attempt.assessment?.criteria ?? []) : [];
  const levelOf = (o: ApiOutcome): number => {
    const levels = attempt.activity.rubric.criteria
      .filter((c) => c.competency_id === o.competency_id)
      .flatMap((c) => given.filter((g) => g.criterion_id === c.id).map((g) => LEVEL_ORDER.indexOf(g.level)));
    // An outcome's level is the best its criteria were given, as the analytics count it.
    return levels.length > 0 ? Math.max(...levels) : LEVEL_ORDER.length;
  };
  return outcomes.reduce<ApiOutcome | null>((lowest, o) => (lowest === null || levelOf(o) < levelOf(lowest) ? o : lowest), null);
}

const SUPPORT: Readonly<Record<string, string>> = { guided: 'Guided', independent: 'Independent', exam: 'Exam conditions', unknown: 'Unknown' };
const NOT_ASSESSED = 'Not yet assessed';

/** Which measure says something about a dimension, and what it counts. The rest have no measure yet. */
const DIMENSION_MEASURES: Readonly<Record<string, readonly [key: 'independent_success' | 'strategy_recovery' | 'transfer' | 'retention', unit: string]>> = {
  Execution: ['independent_success', 'tasks'],
  'Self-correction': ['strategy_recovery', 'opportunities'],
  'Knowledge transfer': ['transfer', 'tasks'],
  Retention: ['retention', 'checks'],
};

/**
 * The learner's independence on the outcome the work was assessed lowest on, as the analytics last worked it out:
 * each measure as its own count, never added into one figure or a level. A measure with nothing to count says so,
 * and before the first analysis every one awaits it. The evidence history is read from the records.
 */
export function independenceOf(answer: ApiIndependence | null, attempt: ApiAttempt): IndependenceView | null {
  const outcome = answer ? gapOutcome(answer.outcomes ?? [], attempt) : null;
  if (!answer || !outcome) return null;
  const m = outcome.measures;
  const count = (measure: ApiMeasure | undefined): { done: number; of: number } => ({ done: measure?.numerator ?? 0, of: measure?.denominator ?? 0 });
  const retention = count(m?.retention);
  const handedIn = (answer.work ?? []).filter((w) => w.handed_in_on !== null);
  return {
    level: '',
    outcome: outcome.description,
    none: m ? 'No evidence yet' : 'Awaiting analysis',
    measures: [
      { label: 'Independent tasks', short: 'Independent problem-solving', ...count(m?.independent_success), unit: 'tasks', onCard: true },
      { label: 'Self-correction', short: 'Self-correction', ...count(m?.strategy_recovery), unit: 'opportunities', onCard: true },
      { label: 'New situations', short: 'Application to unfamiliar situations', ...count(m?.transfer), unit: 'tasks', onCard: true },
    ],
    retention: retention.of > 0 ? `${retention.done} of ${retention.of} checks` : 'Pending',
    latestSupport: handedIn.length > 0 ? (SUPPORT[handedIn[handedIn.length - 1].support] ?? 'Unknown') : '–',
    dimensions: INDEPENDENCE_DIMENSIONS.map((d) => {
      const source = DIMENSION_MEASURES[d.name];
      const seen = source ? count(m?.[source[0]]) : { done: 0, of: 0 };
      const none = d.name === 'Retention' ? 'Awaiting assessment' : NOT_ASSESSED;
      return { ...d, evidence: source && seen.of > 0 ? `Shown in ${seen.done} of ${seen.of} ${source[1]}` : none };
    }),
    history: (answer.work ?? []).map((w) => ({
      activity: w.title,
      support: w.status === 'scheduled' ? 'Scheduled' : (SUPPORT[w.support] ?? 'Unknown'),
      result: w.percent === null ? '' : `${w.percent}%`,
    })),
  };
}

/**
 * The open learner's work. `attempt` is null for a learner who has handed nothing in, and while the work loads;
 * `plan` is what the server says fits the gap, null until it has answered and for work that is not assessed;
 * `independence` is the analytics' last answer for the learner, null until it is read.
 */
export function workOf(row: QueueRow, attempt: ApiAttempt | null, plan: ApiPlanView | null = null, independence: ApiIndependence | null = null): LearnerWork {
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
    independence: independenceOf(independence, attempt),
    followUps: followUpsOf(attempt),
    plan: plan && assessment?.released ? planOf(plan) : null,
    improvement: improvementOf(attempt),
    decision: decisionLabel(improvementFollowUp(attempt)?.decision ?? ''),
    history: historyOf(attempt),
  };
}

/** The whole page: the activity's head, the marking guide, the queue and the open learner's work. */
export function viewOf(queue: ApiQueue, openLearner: string | null, attempt: ApiAttempt | null, base: string, plan: ApiPlanView | null = null, independence: ApiIndependence | null = null): MarkingView {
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
    open: row ? workOf(row, attempt && String(attempt.learner) === row.id ? attempt : null, plan, independence) : null,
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
    suggestion: suggestionUse(attempt.suggestion, input.rejected),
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
