/**
 * Reviewing how catalogue resources and past papers line up with a level's curriculum version
 * (docs/curriculum-cbc.md, phase 3; /api/v1/curriculum/alignment/…). Platform admins only.
 * Nothing here decides a status: a resource is unverified until a reviewer says otherwise.
 */
import type { BadgeTone } from '@/components/ui';
import type { components } from '@/lib/api/schema';

import { pagesLabel, type Programme } from './programme';

export type AlignmentStatus = components['schemas']['AlignmentStatus'];
export type PaperLabel = components['schemas']['PaperLabel'];
export type AlignmentResource = components['schemas']['AlignmentResource'];
export type AlignmentLevelPage = components['schemas']['AlignmentLevelPage'];
export type AlignmentReview = components['schemas']['AlignmentReview'];
export type AlignmentMapping = components['schemas']['AlignmentMapping'];
export type AlignmentEvent = components['schemas']['AlignmentEvent'];
export type AlignmentMappingInput = components['schemas']['AlignmentMappingInput'];
export type PartKind = AlignmentMapping['part_kind'];
export type ResourceKind = AlignmentResource['kind'];

export const STATUSES: readonly AlignmentStatus[] = ['unverified', 'aligned', 'partially_aligned', 'supplementary', 'legacy', 'misclassified', 'archived'];

export const STATUS_LABELS: Readonly<Record<AlignmentStatus, string>> = {
  aligned: 'Aligned',
  partially_aligned: 'Partially aligned',
  supplementary: 'Supplementary',
  legacy: 'Legacy',
  unverified: 'Unverified',
  misclassified: 'Misclassified',
  archived: 'Archived',
};

/** What each status means, for the reviewer choosing one. */
export const STATUS_HINTS: Readonly<Record<AlignmentStatus, string>> = {
  aligned: 'Covers the mapped topics as the curriculum sets them.',
  partially_aligned: 'Covers some of the mapped topics, or covers them in part.',
  supplementary: 'Useful alongside the curriculum, but not part of it.',
  legacy: 'Written for the old curriculum.',
  unverified: 'Not yet reviewed.',
  misclassified: 'Filed under the wrong class or subject.',
  archived: 'Kept for the record; no longer recommended.',
};

export const PAPER_LABELS: readonly PaperLabel[] = ['unclassified', 'cbc', 'legacy', 'topic_practice', 'school', 'maple_practice', 'official_uneb', 'sample'];

export const PAPER_LABEL_NAMES: Readonly<Record<PaperLabel, string>> = {
  unclassified: 'Not yet labelled',
  cbc: 'CBC paper',
  legacy: 'Legacy paper',
  topic_practice: 'Topic practice',
  school: 'School paper',
  maple_practice: 'Maple practice',
  official_uneb: 'Official UNEB',
  sample: 'Sample paper',
};

export const PART_KINDS: readonly PartKind[] = ['whole', 'chapter', 'section', 'question'];

export const PART_NAMES: Readonly<Record<PartKind, string>> = {
  whole: 'Whole resource',
  chapter: 'Chapter',
  section: 'Section',
  question: 'Question',
};

const PART_EXAMPLES: Readonly<Record<Exclude<PartKind, 'whole'>, string>> = {
  chapter: 'Chapter 3: Cells',
  section: 'Section B',
  question: 'Question 4',
};

const TYPE_NAMES: Readonly<Record<string, string>> = { past_paper: 'Past paper' };

const MAX_MARKS = 500;
const PAGES = /^([0-9]{1,4}([–-][0-9]{1,4})?)?$/;

export function statusTone(status: AlignmentStatus): BadgeTone {
  switch (status) {
    case 'aligned':
      return 'good';
    case 'partially_aligned':
      return 'info';
    case 'supplementary':
      return 'accent';
    case 'legacy':
      return 'warning';
    case 'misclassified':
      return 'danger';
    default:
      return 'neutral';
  }
}

/** What kind of paper it is, for learners: only once a reviewer labelled it, never "Not yet labelled". */
export function paperKind(label: PaperLabel): string | null {
  return label === 'unclassified' ? null : PAPER_LABEL_NAMES[label];
}

function paperLabelName(label: string): string {
  return PAPER_LABEL_NAMES[label as PaperLabel] ?? label;
}

function typeName(type: string): string {
  const named = TYPE_NAMES[type];
  if (named) return named;
  const words = type.replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function count(n: number, one: string): string {
  return `${n} ${one}${n === 1 ? '' : 's'}`;
}

/** "Textbook · S1 · Biology · 2 mappings" */
export function summaryDetail(r: AlignmentResource): string {
  const parts = [typeName(r.type), r.class_name, r.subject_name];
  if (r.kind === 'exercises') return [...parts, r.mappings > 0 ? 'outcome named' : 'no outcome yet'].filter(Boolean).join(' · ');
  if (r.kind === 'papers') parts.push(paperLabelName(r.paper_label));
  parts.push(r.mappings > 0 ? count(r.mappings, 'mapping') : 'not mapped');
  return parts.filter(Boolean).join(' · ');
}

/** "S1 · Biology · Cells" */
export function mappingPlace(m: AlignmentMapping): string {
  return [m.class_name, m.subject_name, m.topic_id ? m.topic_name : 'whole subject'].join(' · ');
}

/** "Chapter 3: Cells · pp. 12–30", "Question 4 · 8 marks" */
export function mappingParts(m: AlignmentMapping): string {
  const parts = [m.part_kind === 'whole' ? 'The whole resource' : m.part_label, pagesLabel(m.pages)];
  if (typeof m.marks === 'number') parts.push(count(m.marks, 'mark'));
  return parts.filter(Boolean).join(' · ');
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function partOf(detail: Record<string, unknown>): string {
  return text(detail.part_kind) === 'whole' || !text(detail.part_label) ? 'the whole resource' : text(detail.part_label);
}

/** One line for a change in the history. */
export function describeEvent(e: AlignmentEvent): string {
  const d = e.detail;
  switch (e.action) {
    case 'status': {
      const status = STATUS_LABELS[text(d.status) as AlignmentStatus] ?? text(d.status);
      const was = text(d.was);
      const label = text(d.paper_label);
      const changed = was && was !== text(d.status) ? ` (was ${STATUS_LABELS[was as AlignmentStatus] ?? was})` : '';
      return `Marked ${status}${changed}${label ? ` · ${paperLabelName(label)}` : ''}`;
    }
    case 'mapping_added':
      return `Mapped ${partOf(d)}`;
    default:
      return `Removed the mapping of ${partOf(d)}`;
  }
}

/** A mapping as the reviewer types it: numbers stay text until it is sent. */
export interface MappingDraft {
  classId: number | null;
  subjectId: number | null;
  topicId: number | null;
  partKind: PartKind;
  partLabel: string;
  pages: string;
  marks: string;
  competencyIds: readonly number[];
  elementIds: readonly number[];
}

export function emptyDraft(): MappingDraft {
  return { classId: null, subjectId: null, topicId: null, partKind: 'whole', partLabel: '', pages: '', marks: '', competencyIds: [], elementIds: [] };
}

function marksOf(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  return /^[0-9]+$/.test(trimmed) ? Number(trimmed) : NaN;
}

/** What to fix before the draft can be sent, or null. The API checks the same and more. */
export function checkMappingDraft(d: MappingDraft): string | null {
  if (d.classId === null || d.subjectId === null) return 'Choose a class and a subject.';
  if (d.partKind !== 'whole' && !d.partLabel.trim()) {
    return `Say which ${d.partKind}, for example "${PART_EXAMPLES[d.partKind]}".`;
  }
  if (!PAGES.test(d.pages.trim())) return 'Write pages as a number or a range, such as 12–30.';
  if (d.partKind === 'question') {
    const marks = marksOf(d.marks);
    if (marks !== null && !(marks >= 1 && marks <= MAX_MARKS)) return `Marks are a whole number from 1 to ${MAX_MARKS}.`;
  }
  return null;
}

/** The draft as the API takes it. Only questions carry marks; a whole resource has no label. */
export function mappingInput(d: MappingDraft): AlignmentMappingInput {
  return {
    class_level_id: d.classId ?? 0,
    subject_id: d.subjectId ?? 0,
    topic_id: d.topicId,
    part_kind: d.partKind,
    part_label: d.partKind === 'whole' ? '' : d.partLabel.trim(),
    pages: d.pages.trim(),
    marks: d.partKind === 'question' ? marksOf(d.marks) : null,
    competency_ids: d.topicId === null ? [] : [...d.competencyIds],
    element_ids: [...d.elementIds],
  };
}

export interface ReviewLevelChoice {
  id: number;
  name: string;
  curriculum: string;
}

/** The levels with a curriculum version to review against, in the programme's order. */
export function reviewLevels(programme: Programme | undefined): ReviewLevelChoice[] {
  if (!programme) return [];
  return programme.tracks.flatMap((t) =>
    t.levels.flatMap((l) => (l.curriculum ? [{ id: l.id, name: l.name, curriculum: l.curriculum.short_name }] : [])),
  );
}

/** Adds or removes an id from a selection. */
export function toggled(ids: readonly number[], id: number): number[] {
  return ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
}

/** A level's review page as the API should answer it; anything less is refused, so the page shows an error rather than crashing. */
export function checkedLevelPage(data: unknown): AlignmentLevelPage {
  const page = data as Partial<AlignmentLevelPage> | null;
  const whole =
    !!page &&
    typeof page.level?.name === 'string' &&
    typeof page.level.curriculum?.short_name === 'string' &&
    !!page.counts &&
    Array.isArray(page.resources);
  if (!whole) throw new Error('The review came back incomplete.');
  return page as AlignmentLevelPage;
}
