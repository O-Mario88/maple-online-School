/**
 * The NCDC documents behind a level's curriculum, as the Curriculum page shows them:
 * grouped by kind, with what Maple holds, keeps for reference and still awaits.
 */
import type { components } from '@/lib/api/schema';

export type SourceDocument = components['schemas']['SourceDocument'];
export type SourceKind = SourceDocument['kind'];
export type LevelAssessment = components['schemas']['LevelAssessment'];
export type SubjectAssessment = LevelAssessment['subjects'][number];
export type ConstructGuideline = NonNullable<SubjectAssessment['guideline']>;
export type AssessmentConstruct = ConstructGuideline['constructs'][number];

/** The order a curriculum is built in: framework, syllabuses, how they are assessed, then the books. */
const KIND_ORDER: readonly SourceKind[] = [
  'framework',
  'syllabus',
  'assessment_framework',
  'assessment_guidelines',
  'sample_items',
  'prototype',
  'teachers_guide',
  'learners_book',
  'guideline',
];

export const SOURCE_KIND_LABELS: Readonly<Record<SourceKind, string>> = {
  framework: 'Curriculum framework',
  syllabus: 'Syllabuses',
  assessment_framework: 'Assessment framework',
  assessment_guidelines: 'Assessment guidelines',
  sample_items: 'Sample assessment items',
  prototype: 'Textbook prototypes',
  teachers_guide: "Teacher's guides",
  learners_book: "Learner's books",
  guideline: 'Guidelines',
};

export interface SourceShelf {
  kind: SourceKind;
  label: string;
  held: SourceDocument[];
  reference: SourceDocument[];
  awaited: SourceDocument[];
  referenceLabels: string[];
  awaitedLabels: string[];
  /** Why the reference documents are held, each reason once. */
  referenceNotes: string[];
}

/** The review register and phase codes, such as " (NR5)" or " (N4)", that only Maple's own docs explain. */
const REGISTER_CODE = /\s*\((?:NR|PR|N|P)\d+\)/g;

export function plainNote(note: string): string {
  return note.replace(REGISTER_CODE, '').trim();
}

function chipLabel(doc: SourceDocument): string {
  const name = doc.subject_name || doc.title;
  return doc.year ? `${name} (${doc.year})` : name;
}

/** "Lower Secondary Curriculum: Islamic Religious Education Syllabus" → "Islamic Religious Education" */
function titleName(title: string): string {
  const name = title.slice(title.lastIndexOf(': ') + 1).trim();
  return name.replace(/\s+(?:Syllabus|Assessment Guidelines)$/, '');
}

/** Awaited documents by subject; two that share a subject are told apart by their titles. */
function awaitedLabels(awaited: readonly SourceDocument[]): string[] {
  const names = awaited.map((d) => d.subject_name || d.title);
  return awaited.map((d, i) => (names.indexOf(names[i]) !== names.lastIndexOf(names[i]) ? titleName(d.title) : names[i]));
}

function unique(items: readonly string[]): string[] {
  return [...new Set(items.filter((i) => i.length > 0))];
}

export function sourceShelves(docs: readonly SourceDocument[]): SourceShelf[] {
  return KIND_ORDER.flatMap((kind) => {
    const ofKind = docs.filter((d) => d.kind === kind);
    if (ofKind.length === 0) return [];
    const reference = ofKind.filter((d) => d.status === 'reference');
    const awaited = ofKind.filter((d) => d.status === 'awaiting');
    return [
      {
        kind,
        label: SOURCE_KIND_LABELS[kind],
        held: ofKind.filter((d) => d.status === 'verified'),
        reference,
        awaited,
        referenceLabels: reference.map(chipLabel),
        awaitedLabels: awaitedLabels(awaited),
        referenceNotes: unique(reference.map((d) => plainNote(d.note))),
      },
    ];
  });
}

/** "2 held · 1 awaited": reference documents are held too. */
export function sourceCountsLine(docs: readonly SourceDocument[]): string {
  const awaited = docs.filter((d) => d.status === 'awaiting').length;
  const parts = [`${docs.length - awaited} held`];
  if (awaited > 0) parts.push(`${awaited} awaited`);
  return parts.join(' · ');
}

export function shelfLine(shelf: SourceShelf): string {
  const parts: string[] = [];
  if (shelf.held.length > 0) parts.push(`${shelf.held.length} held`);
  if (shelf.reference.length > 0) parts.push(`${shelf.reference.length} for reference`);
  if (shelf.awaited.length > 0) parts.push(`${shelf.awaited.length} awaited`);
  return parts.join(' · ');
}

function authorityYear(authority: string, year: number | null): string {
  return year ? `${authority} ${year}` : authority;
}

/** "NCDC 2019 · ISBN 978-…" */
export function sourceDetail(doc: Pick<SourceDocument, 'authority' | 'year' | 'isbn'>): string {
  const base = authorityYear(doc.authority, doc.year);
  return doc.isbn ? `${base} · ISBN ${doc.isbn}` : base;
}

/** "Assessment Framework … · NCDC 2026 · pp. 4–11" */
export function assessmentSourceLine(assessment: LevelAssessment): string {
  const parts: string[] = [];
  if (assessment.source) {
    parts.push(assessment.source.title, authorityYear(assessment.source.authority, assessment.source.year));
  }
  if (assessment.pages) parts.push(`pp. ${assessment.pages}`);
  return parts.join(' · ');
}

function plural(n: number, word: string): string {
  return `${n} ${n === 1 ? word : `${word}s`}`;
}

/** A construct's topics by the class they are taught in, keeping the order given (class, then curriculum order). */
export function constructTopicsByClass(construct: AssessmentConstruct): { className: string; topics: string[] }[] {
  const groups: { className: string; topics: string[] }[] = [];
  for (const t of construct.topics) {
    const last = groups[groups.length - 1];
    if (last && last.className === t.class) last.topics.push(t.name);
    else groups.push({ className: t.class, topics: [t.name] });
  }
  return groups;
}

/** "Biology Assessment Guidelines · 4 constructs · pp. 1–4", or empty while the guidelines are not held. */
export function guidelineLine(subject: SubjectAssessment): string {
  const g = subject.guideline;
  if (!g) return '';
  const pages = [...new Set(g.constructs.map((c) => c.pages).filter((p) => p.length > 0))];
  const parts = [g.title, plural(g.constructs.length, 'construct')];
  if (pages.length > 0) parts.push(`pp. ${pages.join(', ')}`);
  return parts.join(' · ');
}

/** When the guidelines print another number of constructs than Table 1 counts (NR14), what Maple follows. */
export function guidelineDifference(subject: SubjectAssessment): string | null {
  const held = subject.guideline?.constructs.length;
  if (held === undefined || held === subject.constructs) return null;
  return `Table 1 of the Assessment Framework counts ${plural(subject.constructs, 'construct')}; Maple follows the guidelines’ ${held}.`;
}

/** "Geography (4 constructs) · General Paper (2 constructs)": subjects whose topics are in but whose guidelines are not. */
export function awaitedConstructsLine(subjects: readonly SubjectAssessment[]): string {
  return subjects
    .filter((s) => s.constructs_awaited)
    .map((s) => `${s.name} (${plural(s.constructs, 'construct')})`)
    .join(' · ');
}
