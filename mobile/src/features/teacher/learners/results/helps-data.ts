/** What helps: how marks stood before and after each kind of study. It says what came after, never what caused it. */
import type { components } from '@/lib/api/schema';
import { countOf } from '@/lib/plural';

import type { Topic } from './outcomes-data';
import type { Choice } from './results-data';

export type Help = components['schemas']['StudyKindHelp'];

const KIND: Readonly<Record<Help['kind'], string>> = {
  practice: 'Practice questions', video: 'Video lessons', recording: 'Recorded lessons', squad: 'Study squads', textbook: 'Textbooks', notes: 'Notes', reading: 'Other reading',
  activity: 'Activities', practical: 'Practicals', project: 'Projects', past_paper: 'Past papers', assignment: 'Assignments', live_session: 'Live lessons', other: 'Other study',
};

/** Fewer than this many learners says nothing of a kind of study. The server leaves their marks out too. */
export const FROM_LEARNERS = 'Shown from five learners.';

export const helpName = (h: Help): string => KIND[h.kind];

/** A kind with enough learners behind it to compare. */
export type Compared = Help & { readonly before: number; readonly after: number; readonly change: number };
export const compared = (h: Help): h is Compared => h.before !== null && h.after !== null && h.change !== null;

export const changeWords = (n: number): string => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : 'No change');

export function helpLine(h: Help): string {
  const who = `${helpName(h)}, ${countOf(h.learners, 'learner')} checked`;
  return compared(h) ? `${who}, ${h.before}% before and ${h.after}% after, ${h.change === 0 ? 'no change' : `${h.change > 0 ? 'up' : 'down'} ${Math.abs(h.change)}`}` : `${who}. Too few to compare`;
}

/** Topics by name, as the other tabs' topic filter keeps them. */
export const topicNames = (topics: readonly Topic[]): Choice[] => [{ key: '', label: 'Every topic' }, ...[...new Set(topics.map((t) => t.name))].map((name) => ({ key: name, label: name }))];
