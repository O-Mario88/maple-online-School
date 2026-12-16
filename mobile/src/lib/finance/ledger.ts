import { localToday } from '@/lib/school/attendance';

import type { Invoice } from './fees';

export interface Learner {
  student: number;
  name: string;
  /** The class the learner was billed with, if any. */
  cls: number | null;
  /** Their first invoice, which orders the list. */
  first: number;
}

/** The school's billed learners (voided invoices left out), in the order they were first billed. */
export function billedLearners(invoices: readonly Invoice[]): Learner[] {
  const out = new Map<number, Learner>();
  for (const inv of invoices) {
    if (inv.status === 'void') continue;
    const seen = out.get(inv.student);
    out.set(inv.student, {
      student: inv.student,
      name: inv.student_name,
      cls: seen && seen.first < inv.id ? seen.cls : (inv.class ?? seen?.cls ?? null),
      first: Math.min(inv.id, seen?.first ?? inv.id),
    });
  }
  return [...out.values()].sort((a, b) => a.first - b.first);
}

/** "st-mary-s-kitende-journal-2026-11-03.csv": the school's name made safe for a file name, then what the file holds. */
export function exportFileName(school: string, day = new Date(), kind: 'journal' | 'arrears' | 'payments' | 'statements' = 'journal'): string {
  const slug = school
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${slug || 'school'}-${kind}-${localToday(day)}.csv`;
}
