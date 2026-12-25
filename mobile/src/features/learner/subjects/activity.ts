/**
 * An Activity of Integration or a practical in learners' words (docs/curriculum-cbc.md §9, parts 5a and 5c): the kinds of evidence and
 * Maple's formative levels (not an NCDC scale), where the learner is, the activity in the address (?activity=),
 * and the learner's work as a draft they edit, check and send. A learner's own view of each criterion is theirs:
 * only a teacher's assessment becomes competency evidence, and that happens on the server.
 */
import type { BadgeTone } from '@/components/ui';
import type { components } from '@/lib/api/schema';
import { dayMonthYear, shortDate } from '@/lib/format/dates';

export type ActivitySummary = components['schemas']['LearnerActivitySummary'];
export type ActivityDetail = components['schemas']['Activity'];
export type ActivityAttempt = components['schemas']['ActivityAttempt'];
export type LearnerActivity = components['schemas']['LearnerActivity'];
export type ActivityAttemptInput = components['schemas']['ActivityAttemptInput'];
/** A task a teacher scheduled to follow a learner's assessed work, as the learner reads it. */
export type ActivityFollowUp = components['schemas']['ActivityFollowUp'];
export type ActivityDiscussion = components['schemas']['ActivityDiscussion'];
export type ActivityDiscussionMessage = components['schemas']['ActivityDiscussionMessage'];
export type ActivityLevel = components['schemas']['ActivityLevel'];
export type EvidenceKind = components['schemas']['ActivityEvidenceKind'];
export type PracticalVerification = components['schemas']['PracticalVerification'];
type AttemptStatus = ActivitySummary['attempt_status'];

export const EVIDENCE_LABELS: Readonly<Record<EvidenceKind, string>> = {
  written_report: 'Written report',
  data_calculations: 'Data and calculations',
  observations: 'Observations',
  recommended_solution: 'Recommended solution',
  analysis: 'Analysis',
  conclusion: 'Conclusion',
  comparison_table: 'Comparison table',
  research_report: 'Research report',
};

/** What each kind of evidence asks the learner to write. */
export const EVIDENCE_PROMPTS: Readonly<Record<EvidenceKind, string>> = {
  written_report: 'Explain what you did, what you found and why it matters.',
  data_calculations: 'Show the figures you used and your working, step by step.',
  observations: 'Describe what you saw, heard or measured, and where.',
  recommended_solution: 'Say what should be done and why it solves the problem.',
  analysis: 'Explain what your results show and why.',
  conclusion: 'Answer the aim: what did you find out?',
  comparison_table: 'Set the options side by side, one fact on each line.',
  research_report: 'Say what you looked into, where you looked, and what you found.',
};

const SEEN: Readonly<Record<PracticalVerification['method'], string>> = { in_person: 'in person', live_lesson: 'in a live lesson' };

/** How and by whom a teacher saw a practical done (spec §30), once they have; a video alone never counts. */
export function verificationLine(v: PracticalVerification | null): string {
  if (!v) return '';
  return `Verified ${SEEN[v.method]} by ${v.verified_by || 'your teacher'}, ${dayMonthYear(v.verified_at)}`;
}

export const LEVELS: readonly ActivityLevel[] = ['further_practice', 'developing', 'demonstrating'];

export const LEVEL_LABELS: Readonly<Record<ActivityLevel, string>> = {
  further_practice: 'Further practice recommended',
  developing: 'Developing',
  demonstrating: 'Demonstrating competency',
};

const BADGES: Readonly<Record<AttemptStatus, { label: string; tone: BadgeTone } | null>> = {
  '': null,
  in_progress: { label: 'In progress', tone: 'info' },
  submitted: { label: 'Handed in', tone: 'accent' },
  returned: { label: 'Returned for improvement', tone: 'warning' },
  assessed: { label: 'Assessed', tone: 'good' },
};

/** Where the learner is on an activity; nothing before they start. */
export function attemptBadge(status: AttemptStatus): { label: string; tone: BadgeTone } | null {
  return BADGES[status];
}

/**
 * Whose it is when it is Maple's: written on a syllabus Maple holds (docs/curriculum-primary.md), or illustrative until
 * its outcomes come from one. A school's own needs no words.
 */
export function mapleLabel(a: { origin: string; outcomes_verified: boolean }, what: 'activity' | 'project' | 'practical'): string {
  if (a.origin !== 'maple') return '';
  return a.outcomes_verified ? `Maple CBC ${what}` : `Illustrative Maple ${what}`;
}

/** "3 steps · Due Sat 12 Dec", with whose it is when it is Maple's and Closed once archived. */
export function activityLine(a: ActivitySummary, now: Date = new Date()): string {
  return [
    `${a.steps} ${a.steps === 1 ? 'step' : 'steps'}`,
    a.due_at ? `Due ${shortDate(a.due_at, now)}` : '',
    mapleLabel(a, 'activity'),
    a.status === 'archived' ? 'Closed' : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/** The activity in the address, when it is one of the subject's. */
export function parseActivity(param: string | string[] | undefined, activities: readonly ActivitySummary[]): number | null {
  if (typeof param !== 'string' || !/^\d{1,18}$/.test(param)) return null;
  const id = Number(param);
  return activities.some((a) => a.id === id) ? id : null;
}

/** Whether the learner may still change their work: before handing it in, or once it is returned, while the activity is open. */
export function canChange(activity: Pick<ActivityDetail, 'status'>, attempt: Pick<ActivityAttempt, 'status'> | null): boolean {
  if (activity.status !== 'published') return false;
  return attempt === null || attempt.status === 'in_progress' || attempt.status === 'returned';
}

/**
 * The header a save sends: the revision of the work as this device last read it. The API refuses a save that names an
 * older one, so work saved on another device is never replaced unseen. Nothing is sent before the work has been read.
 */
export function readRevision(view: Pick<LearnerActivity, 'attempt'> | undefined): { 'If-Match'?: string } {
  const revision = view?.attempt?.revision;
  return revision === undefined ? {} : { 'If-Match': `"${revision}"` };
}

/** A save Maple refused because the work was changed on another device since this one read it. */
export class ChangedElsewhereError extends Error {}

/** A refused save as the page hears it, in the server's words. */
export function saveRefused(error: unknown, fallback: string): Error {
  const { code, detail = fallback } = (error ?? {}) as { code?: string; detail?: string };
  return code === 'stale_revision' ? new ChangedElsewhereError(detail) : new Error(detail);
}

/**
 * The Idempotency-Key a hand-in is sent with: one for each hand-in of the work (its first, its second after being
 * returned), so every try at the same hand-in carries the same key and the API hands it in once. A try whose answer
 * was lost gets the first answer back. None before the work has been read.
 */
export function handInKey(view: Pick<LearnerActivity, 'attempt'> | undefined): string | null {
  const attempt = view?.attempt;
  return attempt ? `hand-in-${attempt.id}-${attempt.submissions + 1}` : null;
}

/** The Idempotency-Key of the second part's hand-in: it is handed in once, so every try carries the same key. */
export function secondHandInKey(view: Pick<LearnerActivity, 'attempt'> | undefined): string | null {
  return view?.attempt ? `hand-in-${view.attempt.id}-part-2` : null;
}

/** What a save of the second part sends: an answer for each question it asks, or words where it is a prompt alone. */
export type SecondPartInput = { response: string } | { answers: components['schemas']['ActivityPartAnswer'][] };

/** The learner's work as they edit it: evidence as plain text by kind, and their own view of each criterion. */
export interface ActivityDraft {
  plan: string;
  response: string;
  evidence: Readonly<Record<string, string>>;
  views: Readonly<Record<string, ActivityLevel>>;
}

type Kinds = Pick<ActivityDetail, 'evidence_kinds'>;

/** A blank draft with a box for every expected kind of evidence. */
export function emptyDraft(activity: Kinds): ActivityDraft {
  return { plan: '', response: '', evidence: Object.fromEntries(activity.evidence_kinds.map((k) => [k, ''])), views: {} };
}

/** The saved work as a draft, or a blank one before the learner starts. */
export function draftOf(activity: Kinds, attempt: ActivityAttempt | null): ActivityDraft {
  if (!attempt) return emptyDraft(activity);
  return {
    plan: attempt.plan,
    response: attempt.response,
    evidence: Object.fromEntries(activity.evidence_kinds.map((k) => [k, attempt.evidence[k]?.text ?? ''])),
    views: { ...attempt.self_assessment },
  };
}

/** The expected kinds of evidence the draft has no words for yet. */
export function missingEvidence(activity: Kinds, draft: ActivityDraft): EvidenceKind[] {
  return activity.evidence_kinds.filter((k) => !(draft.evidence[k] ?? '').trim());
}

/** What the server keeps: written evidence of the activity's kinds only, and views of its criteria only. */
export function toAttemptInput(activity: Pick<ActivityDetail, 'evidence_kinds' | 'rubric'>, draft: ActivityDraft): ActivityAttemptInput {
  const evidence: Record<string, { text: string }> = {};
  for (const k of activity.evidence_kinds) {
    const text = (draft.evidence[k] ?? '').trim();
    if (text) evidence[k] = { text };
  }
  const criteria = new Set(activity.rubric.criteria.map((c) => String(c.id)));
  const views = Object.fromEntries(Object.entries(draft.views).filter(([id]) => criteria.has(id)));
  return { plan: draft.plan.trim(), response: draft.response.trim(), evidence, self_assessment: views };
}

export interface CriterionResultView {
  id: number;
  name: string;
  competency: string;
  level: string;
  marks: string;
  comment: string;
  /** The learner's own view, beside the teacher's. */
  own: string;
}

/** Each criterion with the teacher's level, marks and comment, once the teacher has returned or assessed the work. */
export function criterionResults(activity: Pick<ActivityDetail, 'rubric'>, attempt: ActivityAttempt): CriterionResultView[] {
  const assessment = attempt.assessment;
  if (!assessment) return [];
  const byId = new Map(assessment.criteria.map((r) => [r.criterion_id, r]));
  return activity.rubric.criteria.flatMap((c) => {
    const r = byId.get(c.id);
    if (!r) return [];
    const own = attempt.self_assessment[String(c.id)];
    return [
      {
        id: c.id,
        name: c.name,
        competency: c.competency,
        level: LEVEL_LABELS[r.level],
        marks: r.marks != null && c.max_marks != null ? `${r.marks} / ${c.max_marks}` : '',
        comment: r.comment ?? '',
        own: own ? LEVEL_LABELS[own] : '',
      },
    ];
  });
}
