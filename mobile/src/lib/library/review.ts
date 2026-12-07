/**
 * Curriculum-first publishing and review of the library (docs/curriculum-cbc.md phase 6c): where an item fits on the
 * curriculum, where it stands in review, and the checklist a reviewer confirms. The API decides; these words and
 * checks match it so the forms can say what is missing before sending.
 */
import type { BadgeTone } from '@/components/ui/primitives';
import type { components } from '@/lib/api/schema';
import { onDay } from '@/lib/school/offerings';

import type { LibraryItem } from './library';

export type LibraryReview = components['schemas']['LibraryReview'];
export type ReviewStatus = LibraryItem['review_status'];
export type ReviewDecision = 'approve' | 'request_changes';
export type ReviewCheck = NonNullable<components['schemas']['LibraryReviewDecision']['checks']>[number];
export type ReviewStage = components['schemas']['LibraryReviewStage'];
type CheckChoice = { key: ReviewCheck; label: string };
/** A quality assurance score as the reviewer types it. */
export interface ScoreDraft {
  conformity: string;
  content: string;
}
type Scope = 'private' | 'class' | 'institution' | 'global';

/** What a reviewer confirms before approving (§46), in the API's order. */
export const REVIEW_CHECKS: readonly { key: ReviewCheck; label: string }[] = [
  { key: 'classification', label: 'Curriculum classification is right' },
  { key: 'class_subject', label: 'Class and subject are right' },
  { key: 'topic_outcomes', label: 'Topic and learning outcomes match the content' },
  { key: 'correctness', label: 'Content is correct' },
  { key: 'competency_approach', label: 'Follows a competency-based approach' },
  { key: 'assessment', label: 'Assessment method suits the outcomes' },
  { key: 'copyright', label: 'Free of copyright problems' },
  { key: 'accessibility', label: 'Accessible to learners who need it' },
  { key: 'age', label: 'Appropriate for the learners’ age' },
];

/**
 * Maple's books are reviewed in four stages (docs/curriculum-ncdc.md, N6c), after NCDC's Material Development Process;
 * each confirms its own checks, in Maple's words from the Textbook Specification, and final approval 6c's.
 */
export const STAGES: readonly { key: ReviewStage; label: string; words: string }[] = [
  { key: 'subject_review', label: 'Subject Review', words: 'subject review' },
  { key: 'quality_assurance', label: 'Quality Assurance', words: 'quality assurance' },
  { key: 'design_layout', label: 'Design and Layout', words: 'design and layout' },
  { key: 'final_approval', label: 'Final Approval', words: 'final approval' },
];

export const STAGE_CHECKS: Record<ReviewStage, readonly CheckChoice[]> = {
  subject_review: [
    { key: 'outcomes_present', label: 'Every learning outcome of the topic is present' },
    { key: 'planner_order', label: 'Follows the planner’s order and terms' },
    { key: 'time_fits', label: 'Fits the periods the planner gives' },
    { key: 'syllabus_order', label: 'Content is organised as the syllabus is' },
    { key: 'skills_values', label: 'Develops the generic skills and values' },
  ],
  quality_assurance: [
    { key: 'facts', label: 'Facts and figures are right' },
    { key: 'language', label: 'British English at an average learner’s level' },
    { key: 'instructions', label: 'Instructions read the same way in every region' },
    { key: 'assessment_levels', label: 'Assessment at three levels' },
    { key: 'self_marked', label: 'Exercises a learner can mark' },
    { key: 'problem_solving', label: 'Builds problem solving' },
    { key: 'revision_integration', label: 'Revision and the Activity of Integration' },
  ],
  design_layout: [
    { key: 'pictures', label: 'Pictures are relevant, captioned, numbered, Ugandan and used' },
    { key: 'page_balance', label: 'Pages balance text and pictures' },
    { key: 'sensitivity', label: 'Sensitive to gender, culture and religion' },
    { key: 'readability', label: 'Reads well at the reader’s zoom' },
    { key: 'accessibility', label: 'Contrast, alternative text and a spoken reading order' },
  ],
  final_approval: REVIEW_CHECKS,
};

export const MAX_CONFORMITY = 40;
export const MAX_CONTENT = 60;

function stageOf(key: ReviewStage) {
  return STAGES.find((s) => s.key === key) ?? STAGES[0];
}

/** "Stage 2 of 4, Quality Assurance" for a Maple book; null for any other item. */
export function stageStep(item: Pick<LibraryItem, 'review_stage'>): { number: number; of: number; label: string } | null {
  if (!item.review_stage) return null;
  return { number: STAGES.findIndex((s) => s.key === item.review_stage) + 1, of: STAGES.length, label: stageOf(item.review_stage).label };
}

/** What a reviewer confirms for this item: its stage's checks for a Maple book, else 6c's. */
export function checksFor(item: Pick<LibraryItem, 'review_stage'>): readonly CheckChoice[] {
  return item.review_stage ? STAGE_CHECKS[item.review_stage] : REVIEW_CHECKS;
}

function wholeIn(text: string, max: number): number | null {
  const t = text.trim();
  return /^\d+$/.test(t) && Number(t) <= max ? Number(t) : null;
}

function scoreProblem(score: ScoreDraft): string | null {
  if (!score.conformity.trim() && !score.content.trim()) return 'Score the chapter out of 100 before passing quality assurance.';
  return wholeIn(score.conformity, MAX_CONFORMITY) === null || wholeIn(score.content, MAX_CONTENT) === null
    ? 'Score conformity out of 40 and content and presentation out of 60.'
    : null;
}

/** The score a quality assurance decision sends, once both parts are whole numbers in range. */
export function scoreInput(stage: ReviewStage | null, score: ScoreDraft): { score?: { conformity: number; content: number } } {
  const conformity = wholeIn(score.conformity, MAX_CONFORMITY);
  const content = wholeIn(score.content, MAX_CONTENT);
  return stage === 'quality_assurance' && conformity !== null && content !== null ? { score: { conformity, content } } : {};
}

/** The reviewer's button for passing the item at its stage. */
export function approveLabel(stage: ReviewStage | null): string {
  return !stage || stage === 'final_approval' ? 'Approve and Publish' : `Pass ${stageOf(stage).label}`;
}

/** What the reviewer reads once a decision is sent. */
export function decidedMessage(item: Pick<LibraryItem, 'title' | 'review_stage'>, decision: ReviewDecision): string {
  const stage = item.review_stage;
  if (decision === 'request_changes') {
    return stage ? `Returned “${item.title}” to its author at ${stageOf(stage).words}.` : `Asked for changes to “${item.title}”. Its author reads your note.`;
  }
  const next = stage ? STAGES[STAGES.findIndex((s) => s.key === stage) + 1] : undefined;
  return next ? `Passed “${item.title}” to ${next.words}.` : `Approved “${item.title}”. Learners now see it.`;
}

export const MAX_SUPPLEMENTARY = 120;
export const MAX_REVIEW_NOTE = 2000;

const BADGES: Record<ReviewStatus, { label: string; tone: BadgeTone }> = {
  draft: { label: 'Draft', tone: 'neutral' },
  submitted: { label: 'Submitted for Review', tone: 'warning' },
  changes_requested: { label: 'Changes Requested', tone: 'danger' },
  approved: { label: 'Academically Approved', tone: 'good' },
  published: { label: 'Published', tone: 'info' },
};

/** The badge for where an item stands in review. */
export function reviewBadge(item: Pick<LibraryItem, 'review_status'> & Partial<Pick<LibraryItem, 'review_stage'>>): { label: string; tone: BadgeTone } {
  const stage = item.review_stage ? stageOf(item.review_stage).label : null;
  if (stage && item.review_status === 'submitted') return { label: `In ${stage}`, tone: 'warning' };
  if (stage && item.review_status === 'changes_requested') return { label: `Returned at ${stage}`, tone: 'danger' };
  return BADGES[item.review_status];
}

/** "S1 · Biology · Cells", with a supplementary topic marked as such. */
export function placementLine(item: LibraryItem): string {
  if (!item.class_level_name || !item.subject_name) return 'Not yet placed on the curriculum';
  const topic = item.topic_name || (item.supplementary_topic ? `${item.supplementary_topic} (supplementary topic)` : '');
  return [item.class_level_name, item.subject_name, topic].filter(Boolean).join(' · ');
}

/** An item's place as the form edits it: an official topic with outcomes, or a supplementary topic's name. */
export interface Placement {
  classLevel: number | null;
  subject: number | null;
  topic: number | null;
  outcomes: number[];
  supplementary: boolean;
  supplementaryName: string;
}

export function emptyPlacement(): Placement {
  return { classLevel: null, subject: null, topic: null, outcomes: [], supplementary: false, supplementaryName: '' };
}

/** Whether an item for this audience must be placed before it is saved. */
export function needsPlacement(scope: Scope): boolean {
  return scope === 'institution' || scope === 'global';
}

/** What is missing from a placement, in the API's terms; null when it can be sent. */
export function placementProblem(p: Placement, scope: Scope, topicHasOutcomes: boolean): string | null {
  const name = p.supplementaryName.trim();
  if (p.supplementary && name.length > MAX_SUPPLEMENTARY) return 'Keep the supplementary topic to 120 characters.';
  if (!needsPlacement(scope)) return null;
  if (p.classLevel === null || p.subject === null) return 'Choose the class and subject it is for.';
  if (p.supplementary) return name ? null : 'Name the supplementary topic.';
  if (p.topic === null) return 'Choose one of the class’s topics, or name a supplementary topic.';
  if (topicHasOutcomes && p.outcomes.length === 0) return 'Choose the learning outcomes it covers.';
  return null;
}

/** The placement as the API takes it: an official topic with outcomes, or a supplementary topic alone. */
export function placementInput(p: Placement) {
  return {
    class_level: p.classLevel,
    subject: p.subject,
    topic: p.supplementary ? null : p.topic,
    supplementary_topic: p.supplementary ? p.supplementaryName.trim() : '',
    outcomes: p.supplementary ? [] : [...p.outcomes],
  };
}

/** An item's place, to revise it. */
export function placementOf(item: LibraryItem): Placement {
  return {
    classLevel: item.class_level ?? null,
    subject: item.subject ?? null,
    topic: item.topic ?? null,
    outcomes: item.outcomes.map((o) => o.id),
    supplementary: item.supplementary_topic !== '',
    supplementaryName: item.supplementary_topic,
  };
}

/** What stops a decision being sent; null when it can be. */
export function decisionProblem(
  decision: ReviewDecision,
  checks: readonly ReviewCheck[],
  note: string,
  stage: ReviewStage | null = null,
  score: ScoreDraft = { conformity: '', content: '' },
): string | null {
  if (note.trim().length > MAX_REVIEW_NOTE) return 'Keep the note to 2,000 characters.';
  if (decision === 'request_changes') return note.trim() ? null : 'Say what the author should change.';
  const list = stage ? STAGE_CHECKS[stage] : REVIEW_CHECKS;
  if (list.some((c) => !checks.includes(c.key))) {
    return stage && stage !== 'final_approval'
      ? `Confirm all ${list.length} checks of ${stageOf(stage).words} before passing it.`
      : `Confirm all ${list.length} checks before approving.`;
  }
  return stage === 'quality_assurance' ? scoreProblem(score) : null;
}

/** "Changes requested by … for the school on Dec 6, 2026." */
export function reviewLine(review: LibraryReview): string {
  if (review.stage) {
    const words = stageOf(review.stage).words;
    const did = review.decision === 'approved' ? `Passed ${words}` : `Changes requested at ${words}`;
    const scored = review.score ? `, scored ${review.score.total} out of 100` : '';
    return `${did}${review.reviewer_name ? ` by ${review.reviewer_name}` : ''}${onDay(review.reviewed_at)}${scored}.`;
  }
  const what = review.decision === 'approved' ? 'Approved' : 'Changes requested';
  const forWhom = review.reviewed_as === 'maple' ? 'Maple' : 'the school';
  const by = review.reviewer_name ? ` by ${review.reviewer_name}` : '';
  return `${what}${by} for ${forWhom}${onDay(review.reviewed_at)}.`;
}

function passedJustBefore(passed: ReviewStage, now: ReviewStage): boolean {
  return STAGES.findIndex((s) => s.key === passed) + 1 === STAGES.findIndex((s) => s.key === now);
}

/** The review that decided where an item stands now; an older one is left out once the author resubmits. */
export function currentReview(item: LibraryItem): LibraryReview | null {
  const review = item.review;
  if (!review) return null;
  if (item.review_status === 'changes_requested') return review.decision === 'changes_requested' ? review : null;
  if (item.review_stage && item.review_status === 'submitted') return review.decision === 'approved' && review.stage && passedJustBefore(review.stage, item.review_stage) ? review : null;
  return item.approved && review.decision === 'approved' ? review : null;
}

/** Where an item goes: a school's library, the author's own shelf, or all of Maple. */
export type Destination = { scope: 'institution'; school: number } | { scope: 'private' } | { scope: 'global' };

/**
 * Whether an item added to `where` waits for a reviewer: a Maple-wide item for Maple unless an administrator adds it,
 * a Maple book (`book`) always, and a school item where the school reviews what this author adds (`reviewed`, from the
 * review queue).
 */
export function waitsForReview(where: Destination, admin: boolean, reviewed: readonly number[], book = false): boolean {
  if (where.scope === 'global') return !admin || book;
  return where.scope === 'institution' && reviewed.includes(where.school);
}

/** The add form's button. */
export function saveAction(where: Destination, opts: { editing: boolean; admin: boolean; reviewed: readonly number[]; book?: boolean }): string {
  if (opts.editing) return 'Save and Resubmit';
  return waitsForReview(where, opts.admin, opts.reviewed, opts.book) ? 'Submit for Review' : 'Add';
}

/** What the author reads once an item is saved. */
export function savedMessage(item: LibraryItem): string {
  if (item.review_stage && item.review_status === 'submitted') {
    return `“${item.title}” waits at ${stageOf(item.review_stage).words}. Learners see it once it passes all four stages.`;
  }
  switch (item.review_status) {
    case 'submitted':
      return `“${item.title}” is submitted for review. Learners see it once ${item.visibility_scope === 'global' ? 'Maple' : 'your school'} approves it.`;
    case 'draft':
      return `Saved “${item.title}” as a draft only you see.`;
    default:
      return `Added “${item.title}”.`;
  }
}

const SUBMISSION_ORDER: readonly ReviewStatus[] = ['changes_requested', 'submitted', 'approved'];

/** The author's items in review: those returned to them first, then those waiting, then those approved. */
export function mySubmissions(items: readonly LibraryItem[], me: number): LibraryItem[] {
  return items
    .filter((i) => i.uploaded_by === me && SUBMISSION_ORDER.includes(i.review_status))
    .sort((a, b) => SUBMISSION_ORDER.indexOf(a.review_status) - SUBMISSION_ORDER.indexOf(b.review_status));
}
