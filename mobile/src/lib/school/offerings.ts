/**
 * A school's subject matrix (docs/curriculum-cbc.md phase 6a): which of each class's electives the school offers.
 * Its leaders choose on Academics › Subjects & Matrix; its learners then choose among those on /get-started.
 */
import type { components } from '@/lib/api/schema';
import { electiveRange } from '@/lib/curriculum/programme';

export type SchoolOfferings = components['schemas']['SchoolOfferings'];
export type OfferingClass = components['schemas']['OfferingClass'];
export type OfferingSubject = components['schemas']['OfferingSubject'];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const UNGROUPED = 'Electives';

/** " on Dec 6, 2026" for an API timestamp, or nothing without one. */
export function onDay(iso: string | null | undefined): string {
  if (!iso) return '';
  const when = new Date(iso);
  return ` on ${MONTHS[when.getUTCMonth()]} ${when.getUTCDate()}, ${when.getUTCFullYear()}`;
}

/** The ids of the electives the school offers in a class (every one until it chooses). */
export function offeredIds(cls: OfferingClass): number[] {
  return cls.electives.filter((s) => s.offered).map((s) => s.id);
}

/** A class's electives in the curriculum's groups, in the order they first appear. */
export function offeringGroups(cls: OfferingClass): { name: string; subjects: OfferingSubject[] }[] {
  const groups: { name: string; subjects: OfferingSubject[] }[] = [];
  for (const s of cls.electives) {
    const name = s.group || UNGROUPED;
    const at = groups.findIndex((g) => g.name === name);
    if (at < 0) groups.push({ name, subjects: [s] });
    else groups[at] = { name, subjects: [...groups[at].subjects, s] };
  }
  return groups;
}

/** Ticks or unticks one elective, returning a new list. */
export function toggleOffered(ids: readonly number[], id: number): number[] {
  return ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
}

/** How many electives the class's learners take, or null where the curriculum doesn't say. */
export function electiveRule(cls: OfferingClass): string | null {
  if (cls.min_electives === null || cls.max_electives === null) return null;
  return `${cls.class_name} learners take ${electiveRange(cls.min_electives, cls.max_electives)}.`;
}

/** What stops the school's choice being saved, as the server would say it; null when it can be. */
export function offeringProblem(cls: OfferingClass, ids: readonly number[]): string | null {
  const min = cls.min_electives ?? 0;
  if (ids.length >= min) return null;
  return `Offer at least ${min === 1 ? 'one elective' : `${min} electives`} in ${cls.class_name}, so its learners can choose.`;
}

/** Whether the school has chosen a class's electives yet, and who did and when. */
export function offeringNote(cls: OfferingClass): string {
  if (!cls.set) return `Not set up yet: ${cls.class_name} offers every elective until you choose.`;
  const day = onDay(cls.updated_at);
  return cls.updated_by ? `Set by ${cls.updated_by}${day}.` : `Set${day}.`;
}

/** Where the school offers an elective (by class name), or null for a subject that is no class's elective. */
export function subjectOffering(page: SchoolOfferings, code: string): { classes: string[]; offered: boolean } | null {
  const classes = page.classes.filter((c) => c.electives.some((s) => s.code === code));
  if (classes.length === 0) return null;
  const offeredIn = classes.filter((c) => c.electives.some((s) => s.code === code && s.offered)).map((c) => c.class_name);
  return { classes: offeredIn, offered: offeredIn.length > 0 };
}
