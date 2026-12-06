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
export function reviewBadge(item: Pick<LibraryItem, 'review_status'>): { label: string; tone: BadgeTone } {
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
export function decisionProblem(decision: ReviewDecision, checks: readonly ReviewCheck[], note: string): string | null {
  if (note.trim().length > MAX_REVIEW_NOTE) return 'Keep the note to 2,000 characters.';
  if (decision === 'approve') {
    const missing = REVIEW_CHECKS.some((c) => !checks.includes(c.key));
    return missing ? `Confirm all ${REVIEW_CHECKS.length} checks before approving.` : null;
  }
  return note.trim() ? null : 'Say what the author should change.';
}

/** "Changes requested by … for the school on Dec 6, 2026." */
export function reviewLine(review: LibraryReview): string {
  const what = review.decision === 'approved' ? 'Approved' : 'Changes requested';
  const forWhom = review.reviewed_as === 'maple' ? 'Maple' : 'the school';
  const by = review.reviewer_name ? ` by ${review.reviewer_name}` : '';
  return `${what}${by} for ${forWhom}${onDay(review.reviewed_at)}.`;
}

/** The review that decided where an item stands now; an older one is left out once the author resubmits. */
export function currentReview(item: LibraryItem): LibraryReview | null {
  const review = item.review;
  if (!review) return null;
  if (item.review_status === 'changes_requested') return review.decision === 'changes_requested' ? review : null;
  return item.approved && review.decision === 'approved' ? review : null;
}

/** Where an item goes: a school's library, the author's own shelf, or all of Maple. */
export type Destination = { scope: 'institution'; school: number } | { scope: 'private' } | { scope: 'global' };

/**
 * Whether an item added to `where` waits for a reviewer: a Maple-wide item for Maple unless an administrator adds it,
 * and a school item where the school reviews what this author adds (`reviewed`, from the review queue).
 */
export function waitsForReview(where: Destination, admin: boolean, reviewed: readonly number[]): boolean {
  if (where.scope === 'global') return !admin;
  return where.scope === 'institution' && reviewed.includes(where.school);
}

/** The add form's button. */
export function saveAction(where: Destination, opts: { editing: boolean; admin: boolean; reviewed: readonly number[] }): string {
  if (opts.editing) return 'Save and Resubmit';
  return waitsForReview(where, opts.admin, opts.reviewed) ? 'Submit for Review' : 'Add';
}

/** What the author reads once an item is saved. */
export function savedMessage(item: LibraryItem): string {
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
