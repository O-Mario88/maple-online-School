/**
 * Live lessons to register for on the learner home (Edwin, 15 Dec 2026): Maple's open live classes in the coming week
 * that the learner hasn't added to their calendar yet, soonest first.
 */
import type { ApiOpenClass } from '@/lib/classes-hub/hub-from-api';
import { lessonWhen } from '@/lib/lessons/lessons';

/** How many suggestions the home shows. */
const MAX_SUGGESTIONS = 3;
/** How far ahead it looks. */
const AHEAD_MS = 7 * 24 * 3_600_000;

export interface LiveSuggestion {
  id: number;
  title: string;
  subject: string;
  host: string;
  when: string;
}

export function suggestLiveLessons(classes: readonly ApiOpenClass[], now: Date): LiveSuggestion[] {
  const t = now.getTime();
  return classes
    .filter((c) => !c.saved && Date.parse(c.starts_at) > t && Date.parse(c.starts_at) < t + AHEAD_MS)
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
    .slice(0, MAX_SUGGESTIONS)
    .map((c) => ({ id: c.id, title: c.title, subject: c.subject, host: c.host_name, when: lessonWhen(c.starts_at) }));
}
