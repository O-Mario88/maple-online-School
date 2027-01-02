/** The Outcomes tab's words and choices: how the classes stand on each topic, and who shows each of its outcomes. */
import type { components } from '@/lib/api/schema';
import type { Band } from '@/lib/bands';
import { dayMonthYear } from '@/lib/format/dates';

import type { Learner, Purpose, Target } from './results-data';

export type Topic = components['schemas']['TopicStanding'];
export type TopicDetail = components['schemas']['TopicDetail'];
export type Outcome = components['schemas']['OutcomeStanding'];
export type OutcomeLearner = Outcome['learners'][number];

/** The topics a filter leaves, and apart from them those with nothing marked, which say nothing yet. */
export function topicsShown(topics: readonly Topic[], band: string): { marked: Topic[]; waiting: Topic[] } {
  const kept = topics.filter((t) => band === '' || t.band === band);
  return { marked: kept.filter((t) => t.tried > 0), waiting: kept.filter((t) => t.tried === 0) };
}

/** What opens beside the list before the teacher chooses: the first to teach again, or else the first with anything marked. */
export const firstOpen = (topics: readonly Topic[]): Topic | undefined => topics.find((t) => t.band === 'reteach') ?? topics.find((t) => t.tried > 0);

/** Too little marked to judge anyone by is said apart from nothing marked. */
export function assessedWords(t: Topic): string {
  if (t.tried === 0) return 'Nobody assessed yet';
  return t.assessed === 0 ? `${t.tried} of ${t.learners} learners have work marked` : `${t.assessed} of ${t.learners} learners assessed`;
}

export function countWords(o: Outcome): string {
  const words = [o.shown > 0 ? `${o.shown} shown` : '', o.nearly > 0 ? `${o.nearly} nearly there` : '', o.practice > 0 ? `${o.practice} ${o.practice === 1 ? 'needs' : 'need'} practice` : ''].filter(Boolean);
  return words.length > 0 ? words.join(' · ') : 'No marked work names this outcome';
}

export const placeWords = (t: Topic): string => [t.level, t.subject, t.strand].filter(Boolean).join(' › ');

export const LEVEL: Readonly<Record<OutcomeLearner['level'], { readonly says: string; readonly band: Band }>> = {
  demonstrating: { says: 'Shown', band: 'ready' },
  developing: { says: 'Nearly there', band: 'practice' },
  further_practice: { says: 'Needs practice', band: 'reteach' },
};

/** The marked work a learner's level came from, and when it was done. A project another teacher set is not named. */
export const workWords = (l: OutcomeLearner): string => l.work || 'Marked work';
export const workDay = (l: OutcomeLearner): string => dayMonthYear(l.at);

/** The topic's outcomes, the one most learners need practice on first, then the topic as a whole. */
export function outcomeTargets(d: TopicDetail): Target[] {
  const own = d.outcomes
    .filter((o) => o.practice > 0)
    .sort((a, b) => b.practice - a.practice)
    .concat(d.outcomes.filter((o) => o.practice === 0))
    .map((o) => ({ key: `${d.id}:${o.id}`, label: o.name, name: d.name, topic: d.id, outcome: o.id }));
  const whole = { key: `${d.id}:`, label: `${d.name}, the whole topic`, name: d.name, topic: d.id, outcome: null };
  // With no outcome anybody needs practice on, the topic itself is the better start.
  return d.outcomes.some((o) => o.practice > 0) ? [...own, whole] : [whole, ...own];
}

const wanted: Readonly<Record<Purpose, { level: OutcomeLearner['level']; band: Band }>> = {
  support: { level: 'further_practice', band: 'reteach' },
  challenge: { level: 'demonstrating', band: 'ready' },
};

/** Who needs it: on an outcome, by the newest marked work on it; on the whole topic, by their standing. */
export function neededBy(d: TopicDetail, target: Target | null, purpose: Purpose): Pick<Learner, 'id' | 'name' | 'percent'>[] {
  const want = wanted[purpose];
  const outcome = target?.outcome ? d.outcomes.find((o) => o.id === target.outcome) : undefined;
  if (!outcome) return d.results.filter((l) => l.band === want.band);
  const ids = new Set(outcome.learners.filter((l) => l.level === want.level).map((l) => l.id));
  return d.results.filter((l) => ids.has(l.id));
}

/** The calendar's box for a new lesson, filled for the topic. Only one class can be meant when only one is shown. */
export function revisionHref(topic: string, classes: readonly number[]): string {
  const query = [`modal=schedule`, `title=${encodeURIComponent(`Revision: ${topic}`)}`, ...(classes.length === 1 ? [`class=${classes[0]}`] : [])];
  return `/teach/calendar?${query.join('&')}`;
}
