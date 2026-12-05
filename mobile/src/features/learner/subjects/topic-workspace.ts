/**
 * A topic workspace in the Subject Library (GET /api/v1/learner/subjects/{key}/topics/{topic}/,
 * docs/curriculum-cbc.md phase 4) in learners' words: what a reviewer decided about each resource, which parts
 * sit on the topic and which of its outcomes they cover, and the past paper questions that test it. A resource
 * nobody has reviewed carries no badge: nothing is called aligned until a reviewer says so.
 */
import type { BadgeTone } from '@/components/ui';
import type { components } from '@/lib/api/schema';

export type TopicPage = components['schemas']['LearnerTopicPage'];
export type TopicResource = TopicPage['resources'][number];
export type TopicQuestion = TopicPage['questions'][number];
export type TopicPart = TopicResource['parts'][number];
type QuestionPaper = TopicQuestion['paper'];

const ALIGNMENT_BADGES: Readonly<Record<TopicResource['alignment'], { label: string; tone: BadgeTone } | null>> = {
  aligned: { label: 'Matches the curriculum', tone: 'good' },
  partially_aligned: { label: 'Covers part of the topic', tone: 'info' },
  supplementary: { label: 'Extra practice', tone: 'accent' },
  legacy: { label: 'Older syllabus', tone: 'warning' },
  unverified: null,
};

/** The badge for a reviewer's decision; none for a resource nobody has reviewed. */
export function alignmentBadge(status: TopicResource['alignment']): { label: string; tone: BadgeTone } | null {
  return ALIGNMENT_BADGES[status];
}

/** "p. 4" or "pp. 10–14" from a page or a range. */
export function pagesLabel(pages: string): string {
  if (!pages) return '';
  const range = pages.replace('-', '–');
  return range.includes('–') ? `pp. ${range}` : `p. ${range}`;
}

/** The parts placed on the topic, then their pages: "Chapter 2, pp. 10–14". The whole resource needs no words. */
export function partLine(parts: readonly TopicPart[]): string {
  const names = parts
    .filter((p) => p.kind !== 'whole' && p.label)
    .map((p) => p.label)
    .join(' · ');
  const pages = parts
    .map((p) => pagesLabel(p.pages))
    .filter(Boolean)
    .join(', ');
  return [names, pages].filter(Boolean).join(', ');
}

/** How many of the topic's outcomes the resource covers. */
export function coverage(outcomes: readonly number[], total: number): string {
  const n = outcomes.length;
  if (n === 0 || total === 0) return '';
  if (n < total) return `Covers ${n} of ${total} outcomes`;
  if (total === 1) return 'Covers the outcome';
  if (total === 2) return 'Covers both outcomes';
  return `Covers all ${total} outcomes`;
}

/** A resource's line in the workspace: its parts and how much of the topic it covers. */
export function resourceLine(r: TopicResource, outcomes: number): string {
  return [partLine(r.parts), coverage(r.outcomes, outcomes)].filter(Boolean).join(' · ');
}

/** "Question 3 · p. 4 · 6 marks" */
export function questionLine(q: TopicQuestion): string {
  const part = q.kind === 'whole' || !q.label ? 'The whole paper' : q.label;
  const marks = q.marks === null ? '' : `${q.marks} ${q.marks === 1 ? 'mark' : 'marks'}`;
  return [part, pagesLabel(q.pages), marks].filter(Boolean).join(' · ');
}

/** The paper's name with its year, unless the name already says it: "Mathematics Paper 1, 2019". */
export function questionTitle(p: QuestionPaper): string {
  const year = String(p.year);
  return p.title.includes(year) ? p.title : `${p.title}, ${year}`;
}

/** The past paper's own page. */
export function paperHref(p: QuestionPaper) {
  return { pathname: '/past-papers/[board]/[subject]/[year]', params: { board: p.board, subject: p.subject, year: String(p.year) } } as const;
}
