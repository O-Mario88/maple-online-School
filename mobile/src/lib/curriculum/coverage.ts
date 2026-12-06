/**
 * Curriculum coverage (docs/curriculum-cbc.md, 7a): the words and tones for Maple Command's coverage matrix. A subject
 * is described by its learning outcomes, never by how many resources it has.
 */
import type { BadgeTone } from '@/components/ui';
import type { components } from '@/lib/api/schema';

import type { Programme } from './programme';

export type ClassCoverage = components['schemas']['ClassCoverage'];
export type SubjectCoverage = components['schemas']['SubjectCoverage'];
export type SubjectCoverageSummary = components['schemas']['SubjectCoverageSummary'];
export type TopicCoverage = components['schemas']['TopicCoverage'];
export type CoverageCell = components['schemas']['CoverageCell'];
export type OutcomeCoverage = components['schemas']['OutcomeCoverage'];
export type CoverageKind = components['schemas']['CoverageKind'];
export type CoverageStatus = components['schemas']['CoverageStatus'];
export type CoverageExemptionInput = components['schemas']['CoverageExemptionInput'];

export const COVERAGE_KINDS: readonly CoverageKind[] = [
  'books',
  'notes',
  'videos',
  'exercises',
  'assignments',
  'paper_questions',
  'integration',
  'projects',
  'practicals',
  'assessments',
];

export const KIND_LABELS: Record<CoverageKind, string> = {
  books: 'Books and chapters',
  notes: 'Notes',
  videos: 'Recorded lessons',
  exercises: 'Exercises',
  assignments: 'Assignments',
  paper_questions: 'Past-paper questions',
  integration: 'Activities of Integration',
  projects: 'Project work',
  practicals: 'Practicals',
  assessments: 'Assessment resources',
};

export const STATUS_LABELS: Record<CoverageStatus, string> = {
  available: 'Available',
  partial: 'Partially covered',
  under_review: 'Under review',
  requires_update: 'Requires update',
  draft: 'Draft',
  missing: 'Missing',
  not_applicable: 'Not applicable',
};

/** What each status means, for the cell's sheet. */
export const STATUS_HINTS: Record<CoverageStatus, string> = {
  available: 'What counts here covers every learning outcome of the topic.',
  partial: 'Something counts, but not every outcome is covered, or only by a partly aligned resource.',
  under_review: 'Published but not yet reviewed in Curriculum review, or waiting in academic review. It doesn’t count yet.',
  requires_update: 'Reviewed as legacy: it needs updating for the curriculum before it counts.',
  draft: 'Only drafts so far. Nothing counts until it is published and reviewed.',
  missing: 'Maple offers nothing of this kind for the topic yet.',
  not_applicable: 'Marked as not applying, so it is never reported missing.',
};

export function coverageTone(status: CoverageStatus): BadgeTone {
  switch (status) {
    case 'available':
      return 'good';
    case 'partial':
      return 'info';
    case 'under_review':
      return 'accent';
    case 'requires_update':
      return 'warning';
    case 'missing':
      return 'danger';
    default:
      return 'neutral';
  }
}

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** A subject's line: its topics and how many of its outcomes are taught, practised and assessed. */
export function subjectLine(s: SubjectCoverageSummary): string {
  if (s.topics === 0) return 'No topics recorded yet';
  const topics = plural(s.topics, 'topic');
  if (s.outcomes === 0) return `${topics} · no learning outcomes recorded yet`;
  return `${topics} · ${s.outcomes_with_resources} of ${s.outcomes} outcomes taught · ${s.outcomes_with_practice} practised · ${s.outcomes_assessed} assessed`;
}

/** A subject's badge: what most needs attention. */
export function subjectBadge(s: SubjectCoverageSummary): { label: string; tone: BadgeTone } {
  const cells = s.cells as Partial<Record<CoverageStatus, number>>;
  if (s.topics === 0) return { label: 'No topics yet', tone: 'neutral' };
  if (cells.missing) return { label: `${cells.missing} missing`, tone: 'danger' };
  if (cells.under_review) return { label: `${cells.under_review} under review`, tone: 'accent' };
  if (cells.requires_update) return { label: `${cells.requires_update} to update`, tone: 'warning' };
  if (cells.partial || cells.draft) return { label: `${(cells.partial ?? 0) + (cells.draft ?? 0)} partial`, tone: 'info' };
  return { label: 'Covered', tone: 'good' };
}

/** What a cell holds: the resources that count and those still waiting, or where its exemption applies. */
export function cellDetail(cell: CoverageCell): string {
  if (cell.exemption) return cell.exemption.whole_subject ? 'For every topic' : 'For this topic';
  const parts = [];
  if (cell.counted) parts.push(`${cell.counted} counted`);
  if (cell.pending) parts.push(`${cell.pending} waiting`);
  return parts.join(' · ');
}

export function topicLine(t: Pick<TopicCoverage, 'applicable' | 'available'>): string {
  return `${t.available} of ${plural(t.applicable, 'kind')} available`;
}

export function outcomeLine(o: OutcomeCoverage): string {
  if (o.missing && o.learners_with_evidence === 0) return 'Nothing teaches, practises or assesses it yet';
  return [
    plural(o.resources, 'resource'),
    `${o.practice} practice`,
    plural(o.assessments, 'assessment'),
    `${plural(o.learners_with_evidence, 'learner')} with evidence`,
  ].join(' · ');
}

export function outcomeBadge(o: OutcomeCoverage): { label: string; tone: BadgeTone } {
  if (o.missing) return { label: 'Missing', tone: 'danger' };
  if (o.needs_review) return { label: 'Needs review', tone: 'warning' };
  return { label: 'Covered', tone: 'good' };
}

export const MIN_REASON = 3;
export const MAX_REASON = 500;

/** Why a reason can't be sent yet, or null. */
export function exemptionProblem(reason: string): string | null {
  const n = reason.trim().length;
  if (n < MIN_REASON) return 'Say why this kind of resource doesn’t apply.';
  if (n > MAX_REASON) return 'Keep the reason under 500 characters.';
  return null;
}

/** A level's classes, from the national programme. */
export function levelClasses(programme: Programme | undefined, level: number): { id: number; name: string }[] {
  if (!programme) return [];
  const found = programme.tracks.flatMap((t) => t.levels).find((l) => l.id === level);
  return found ? found.classes.map((c) => ({ id: c.id, name: c.name })) : [];
}
