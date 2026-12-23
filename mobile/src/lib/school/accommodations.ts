/**
 * Alternatives a school arranges for its learners (docs/curriculum-cbc.md phase 6b): General Science in place of
 * Biology, Chemistry and Physics, Sign Language in place of English. Only the school's headteacher, deputy and
 * director of studies see who they are arranged for; they arrange them from the subject's form on Academic Structure › Subject Matrix.
 */
import type { components } from '@/lib/api/schema';

import { onDay } from './offerings';

export type SchoolAccommodations = components['schemas']['SchoolAccommodations'];
export type Accommodation = components['schemas']['Accommodation'];
export type AccommodationAlternative = components['schemas']['AccommodationAlternative'];
export type AccommodationLearner = SchoolAccommodations['learners'][number];

/** The longest note the school keeps with an arrangement (the API's limit). */
export const MAX_NOTE = 500;
/** How many learners a search offers at once. */
const MAX_MATCHES = 6;

/** "Biology", "Biology and Physics", "Biology, Chemistry and Physics" */
function listOf(names: readonly string[]): string {
  return names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** What an alternative stands in for and where, as the framework allows it. */
export function alternativeIntro(alt: AccommodationAlternative): string {
  const classes = alt.classes.length > 1 ? `${alt.classes[0]} – ${alt.classes[alt.classes.length - 1]}` : (alt.classes[0] ?? '');
  const where = classes ? ` in ${classes}` : '';
  return `A learner with special educational needs may take ${alt.name} in place of ${listOf(alt.replaces)}${where} when the school arranges it.`;
}

/** An alternative's arrangements: current ones, and those withdrawn (the API sends each group in order). */
export function arrangementsOf(page: SchoolAccommodations, subjectId: number): { current: Accommodation[]; withdrawn: Accommodation[] } {
  const own = page.accommodations.filter((a) => a.subject_id === subjectId);
  return { current: own.filter((a) => !a.withdrawn_at), withdrawn: own.filter((a) => a.withdrawn_at) };
}

/** The school's learners whose name contains the search, leaving out those the alternative is already arranged for. */
export function learnerMatches(page: SchoolAccommodations, subjectId: number, query: string): AccommodationLearner[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const arranged = new Set(arrangementsOf(page, subjectId).current.map((a) => a.learner_id));
  return page.learners.filter((l) => !arranged.has(l.id) && l.name.toLowerCase().includes(q)).slice(0, MAX_MATCHES);
}

/** "Arranged by Dr. James Mukasa on Dec 6, 2026." */
export function arrangedLine(a: Accommodation): string {
  return `Arranged${a.arranged_by ? ` by ${a.arranged_by}` : ''}${onDay(a.arranged_at)}.`;
}

/** "Withdrawn by Mary Deputy on Dec 5, 2026." */
export function withdrawnLine(a: Accommodation): string {
  return `Withdrawn${a.withdrawn_by ? ` by ${a.withdrawn_by}` : ''}${onDay(a.withdrawn_at)}.`;
}

/** Why a note can't be kept, or null. */
export function noteProblem(note: string): string | null {
  const n = [...note.trim()].length;
  return n > MAX_NOTE ? `Keep the note to ${MAX_NOTE} characters (it has ${n}).` : null;
}

/** The alternative a Subjects table row names, when the person may arrange it. */
export function alternativeNamed(page: SchoolAccommodations | null | undefined, name: string): AccommodationAlternative | undefined {
  return page?.alternatives.find((a) => a.name === name);
}
