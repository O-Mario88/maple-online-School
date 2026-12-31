/**
 * A past paper a teacher uploads for their learners (POST /api/v1/teacher/library/files/ with the paper's own fields):
 * whom it is for, which paper it is, and what the Past Papers page shows of it. The file stays in the teacher's library.
 */
import type { components } from '@/lib/api/schema';

export type PaperClass = components['schemas']['ActivityFormClass'];
export type UploadedPaper = components['schemas']['SchoolPaper'];
export type PaperKind = UploadedPaper['kind'];

export interface PaperUpload {
  /** The class level and subject it is for (paperPlaces), KEEP for the library alone, or '' for none chosen. */
  readonly place: string;
  readonly kind: PaperKind;
  readonly year: string;
  readonly name: string;
  readonly minutes: string;
  readonly marks: string;
}

interface Option<K extends string = string> {
  readonly key: K;
  readonly label: string;
}

/** The choice that keeps a paper to the teacher's library. */
export const KEEP = 'library';
/** The kinds of file learners can read a paper in. */
export const PAPER_FILES = ['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'image/png', 'image/jpeg'];

const FIRST_YEAR = 1980;
const MAX_NAME = 40;
const MINUTES = { min: 5, max: 300 } as const;
const MAX_MARKS = 300;

/** The classes a paper can be for: one for each school, class level and subject, since all its learners get it. */
export function paperPlaces(classes: readonly PaperClass[]): readonly Option[] {
  const schools = new Set(classes.map((c) => c.institution_id));
  return classes.filter((c) => placeOf(c, classes) === String(c.id)).map((c) => ({ key: String(c.id), label: `${c.level} ${c.subject}${schools.size > 1 ? ` · ${c.institution}` : ''}` }));
}

/** The place a class's learners share, as paperPlaces keys it: the first class of its school, level and subject. */
export function placeOf(cls: PaperClass, classes: readonly PaperClass[]): string {
  const first = classes.find((c) => c.institution_id === cls.institution_id && c.class_level_id === cls.class_level_id && c.subject_id === cls.subject_id);
  return String((first ?? cls).id);
}

/** The one place there is to choose, so a teacher of one class need not choose it. */
export function onlyPlace(classes: readonly PaperClass[]): string {
  const places = paperPlaces(classes);
  return places.length === 1 ? places[0].key : '';
}

const classOf = (u: PaperUpload, classes: readonly PaperClass[]) => classes.find((c) => String(c.id) === u.place);

/** The kinds of paper a class can have: a national one only where the class leads to an examination. */
export function paperKinds(u: PaperUpload, classes: readonly PaperClass[]): readonly Option<PaperKind>[] {
  const exam = classOf(u, classes)?.exam;
  return [...(exam ? [{ key: 'national' as const, label: `${exam} past paper` }] : []), { key: 'mock', label: 'Mock' }, { key: 'school', label: 'School exam' }];
}

export const emptyPaperUpload = (place = ''): PaperUpload => ({ place, kind: 'national', year: '', name: '', minutes: '', marks: '' });

/** The upload after a change; a kind the class can't have becomes a mock. */
export function changedUpload(u: PaperUpload, patch: Partial<PaperUpload>, classes: readonly PaperClass[]): PaperUpload {
  const next = { ...u, ...patch };
  return paperKinds(next, classes).some((k) => k.key === next.kind) ? next : { ...next, kind: 'mock' };
}

const whole = (raw: string): number => (/^\d+$/.test(raw.trim()) ? Number(raw) : Number.NaN);
const between = (raw: string, min: number, max: number): boolean => whole(raw) >= min && whole(raw) <= max;

/** What the upload still needs, in the API's words, or null. A paper kept to the library needs nothing of this. */
export function uploadProblem(u: PaperUpload, now: Date): string | null {
  if (u.place === KEEP) return null;
  if (!u.place) return 'Choose the class the paper is for.';
  if (!between(u.year, FIRST_YEAR, now.getFullYear())) return `Enter the year of the paper, from ${FIRST_YEAR} to ${now.getFullYear()}.`;
  if (!u.name.trim() || u.name.trim().length > MAX_NAME) return `Say which paper it is, such as Paper 1, in up to ${MAX_NAME} characters.`;
  if (!between(u.minutes, MINUTES.min, MINUTES.max)) return `Enter the time the paper allows, from ${MINUTES.min} to ${MINUTES.max} minutes.`;
  if (!between(u.marks, 1, MAX_MARKS)) return `Enter the paper’s total marks, up to ${MAX_MARKS}.`;
  return null;
}

/** The form fields that put the file on the Past Papers page; none for one kept to the library. */
export function paperFields(u: PaperUpload): Record<string, string> {
  if (u.place === KEEP || !u.place) return {};
  return { paper_class_id: u.place, paper_kind: u.kind, paper_year: u.year.trim(), paper_name: u.name.trim(), paper_minutes: u.minutes.trim(), paper_marks: u.marks.trim() };
}

/** "UCE Mathematics 2023 Paper 1", the name the file is kept under. */
export function uploadTitle(u: PaperUpload, classes: readonly PaperClass[]): string {
  const cls = classOf(u, classes);
  const exam = u.kind === 'national' ? cls?.exam : u.kind === 'mock' ? 'Mock' : 'School exam';
  return [exam, cls?.subject, u.year.trim(), u.name.trim()].filter(Boolean).join(' ');
}

/** "UCE Mathematics 2023 · Paper 1", as the teacher's list of added papers names it. */
export const addedTitle = (p: UploadedPaper): string => `${p.exam} ${p.subject_name} ${p.year} · ${p.paper}`;
