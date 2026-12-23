/**
 * A school's subject matrix (docs/curriculum-cbc.md phase 6a): which of each class's electives the school offers.
 * Its leaders choose on Academic Structure › Subject Matrix; its learners then choose among those on /get-started.
 */
import type { components } from '@/lib/api/schema';

export type SchoolOfferings = components['schemas']['SchoolOfferings'];
export type OfferingClass = components['schemas']['OfferingClass'];
export type OfferingSubject = components['schemas']['OfferingSubject'];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** " on Dec 6, 2026" for an API timestamp, or nothing without one. */
export function onDay(iso: string | null | undefined): string {
  if (!iso) return '';
  const when = new Date(iso);
  return ` on ${MONTHS[when.getUTCMonth()]} ${when.getUTCDate()}, ${when.getUTCFullYear()}`;
}
