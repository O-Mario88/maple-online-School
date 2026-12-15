import type { Term } from './types';

/** The active term, else the latest. */
export function pickTerm(terms: readonly Term[]): Term | null {
  const active = terms.find((t) => t.is_active);
  if (active) return active;
  return [...terms].sort((a, b) => b.start_date.localeCompare(a.start_date))[0] ?? null;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Why a new term can't be saved, or null when it can. */
export function termProblem(name: string, start: string, end: string): string | null {
  if (!name.trim()) return 'Give the term a name, such as Term 1 2027.';
  if (!DATE.test(start.trim()) || !DATE.test(end.trim())) return 'Enter dates like 2027-02-01.';
  if (end.trim() <= start.trim()) return 'The term must end after it starts.';
  return null;
}
