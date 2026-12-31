/** The versions of a library file as its Versions tab and the "Add a new version" box say them, and where the file is used. */
import type { components } from '@/lib/api/schema';

import { libraryDay } from './library-day';

type ApiVersion = components['schemas']['TeacherLibraryVersion'];
export type UsedIn = components['schemas']['TeacherLibraryUse'];

export const WHAT_CHANGED_MAX = 500;

export interface FileVersion {
  version: number;
  name: string;
  /** "30 Dec 2026 · used in 1 assignment" */
  line: string;
  /** What the teacher said changed; empty for the first version. */
  changed: string;
  badge: string;
}

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const NOT_USED: UsedIn = { assignments: 0, activities: 0, classes: 0 };

/** The versions, newest first. One that work opens is in use; the newest is too, since the file itself opens it. */
export function versionRows(versions: readonly ApiVersion[]): FileVersion[] {
  return versions.map((v) => ({
    version: v.version,
    name: v.file_name,
    line: [libraryDay(v.at), v.assignments > 0 ? `used in ${count(v.assignments, 'assignment')}` : ''].filter(Boolean).join(' · '),
    changed: v.what_changed,
    badge: v.newest || v.assignments > 0 ? 'In use' : '',
  }));
}

/** What the box offers for the assignments that use the file; null when none does. */
export function openInWork(next: number, used: UsedIn): string | null {
  if (used.assignments === 0) return null;
  return used.assignments === 1 ? `Open version ${next} in the 1 assignment that uses it` : `Open version ${next} in the ${used.assignments} assignments that use it`;
}

/** What happens to learners, for the box's note. An activity or a reading list opens the file in the library, so always the newest. */
export function versionNote(used: UsedIn): string {
  const lines: string[] = [];
  if (used.assignments > 0) lines.push('Learners who already handed in keep the version they worked from.');
  const always = [used.activities > 0 ? count(used.activities, 'activity', 'activities') : '', used.classes > 0 ? `the reading of ${count(used.classes, 'class', 'classes')}` : ''].filter(Boolean);
  if (always.length > 0) lines.push(`This file is also in ${always.join(' and ')}, which always ${used.activities + used.classes === 1 ? 'opens' : 'open'} the newest version.`);
  return lines.join(' ') || 'The version before this one is kept.';
}

/** What taking the file away does to learners, or null when no work uses it. */
export function trashWarning(used: UsedIn): string | null {
  const places = [
    used.assignments > 0 ? count(used.assignments, 'assignment') : '',
    used.activities > 0 ? count(used.activities, 'activity', 'activities') : '',
    used.classes > 0 ? `the reading of ${count(used.classes, 'class', 'classes')}` : '',
  ].filter(Boolean);
  if (places.length === 0) return null;
  const last = places.pop();
  const where = places.length > 0 ? `${places.join(', ')} and ${last}` : last;
  return `Learners use this file in ${where}. It will stop opening for them, and those who still have the work to do are told.`;
}
