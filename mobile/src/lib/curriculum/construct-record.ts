/**
 * A learner's construct record in an Advanced Secondary subject (docs/curriculum-ncdc.md section 11, N5d): each
 * construct with their assessed Activities of Integration on it combined by their bases (Assessment Framework p. 16),
 * the level's grade weight (Table 5) and descriptor, and once every construct has a level the letter grade from the
 * average weight (Table 6). The learner's Progress page, the term report card and the class's marks word it the same
 * way, always as the school's record, never as a UNEB result or prediction.
 */
import type { components } from '@/lib/api/schema';

import { LEVEL_LABELS } from './bases';

export type ConstructRecord = components['schemas']['ConstructRecord'];
export type ConstructLevel = components['schemas']['ConstructLevel'];
export type ClassConstructs = components['schemas']['ClassConstructs'];
type Tone = 'neutral' | 'accent' | 'good' | 'warning';

export const RECORD_NAME = 'Constructs and subject grade';

/** The line beside a construct record, wherever it shows. */
export const RECORD_NOTE = 'The school’s record from its Activities of Integration, reported to parents. It is not a UNEB result or prediction.';

/** "Grade C · average weight 3.3" once every construct has a level, else how many have one. */
export function gradeLine(r: ConstructRecord): string {
  if (r.grade !== '' && r.average_weight !== null) return `Grade ${r.grade} · average weight ${r.average_weight.toFixed(1)}`;
  if (r.assessed === 0) return 'No construct assessed yet';
  return `${r.assessed} of ${r.constructs.length} constructs assessed`;
}

/** "Outstanding · weight 4 · 25 of 36 from 2 activities", or "Not assessed yet". */
export function constructLine(c: ConstructLevel): string {
  if (!c.result) return 'Not assessed yet';
  const from = `${c.activities} ${c.activities === 1 ? 'activity' : 'activities'}`;
  return `${LEVEL_LABELS[c.result.level]} · weight ${c.weight} · ${c.result.total} of ${c.result.max} from ${from}`;
}

/** The grade's badge tone: calm colours that mark where support is due, never a ranking. */
export function gradeTone(grade: ConstructRecord['grade']): Tone {
  switch (grade) {
    case 'A':
    case 'B':
      return 'good';
    case 'C':
      return 'accent';
    case 'D':
    case 'E':
      return 'warning';
    default:
      return 'neutral';
  }
}
