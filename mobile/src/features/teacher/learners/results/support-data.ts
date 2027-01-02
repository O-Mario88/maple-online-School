/** The Support tab's words and choices: what was set, for whom, where it stands and what comes next. */
import type { components } from '@/lib/api/schema';
import type { Band } from '@/lib/bands';
import { schoolDay, schoolTime, shortDayMonth } from '@/lib/format/dates';
import { countOf } from '@/lib/plural';

import { LEVEL, outcomeTargets, type Topic, type TopicDetail } from './outcomes-data';
import type { Choice, Filters, Target } from './results-data';

export type Support = components['schemas']['SupportLine'];
export type SupportLearner = Support['learners'][number];
type Stage = Support['stage'] | SupportLearner['stage'];

/** A stage in words, and the colour it shares with the suggestions. */
export const STAGE: Readonly<Record<Stage, { readonly says: string; readonly band: Band }>> = {
  needs_you: { says: 'Needs you', band: 'reteach' },
  waiting: { says: 'Waiting for the check', band: 'practice' },
  finished: { says: 'Finished the study', band: 'practice' },
  in_progress: { says: 'In progress', band: 'carry_on' },
  improved: { says: 'Improved', band: 'ready' },
  kept: { says: 'Kept', band: 'ready' },
};

const STAGES: readonly Support['stage'][] = ['needs_you', 'waiting', 'in_progress', 'improved', 'kept'];

export const stageChoices: readonly Choice[] = [{ key: '', label: 'All stages' }, ...STAGES.map((s) => ({ key: s, label: STAGE[s].says }))];

export const topicChoices = (all: readonly Support[]): Choice[] => [
  { key: '', label: 'Every topic' },
  ...[...new Set(all.map((s) => s.topic))].sort((a, b) => a.localeCompare(b)).map((t) => ({ key: t, label: t })),
];

export const supportShown = (all: readonly Support[], f: Filters): Support[] => all.filter((s) => (f.stage === '' || s.stage === f.stage) && (f.topic === '' || s.topic === f.topic));

const day = (d: string): string => shortDayMonth(schoolTime(d, 12));
const firstName = (name: string): string => name.split(' ')[0];
const needing = (s: Support): SupportLearner[] => s.learners.filter((l) => l.stage === 'needs_you');

export function whoWords(s: Support): string {
  if (s.squad) return `Squad: ${s.squad}`;
  if (s.class) return s.class;
  return s.learners.length === 1 ? s.learners[0].name : countOf(s.learners.length, 'learner');
}

const REASON: Readonly<Record<SupportLearner['reason'], string>> = {
  '': '',
  talk: 'Two rounds, no change',
  missed: 'Not shown in the check',
  slipped: 'Shown, then missed later',
  blocked: 'Can’t do the study',
};

/** How far one learner has come: why they need the teacher, or what marked work said before and after. */
export function learnerWords(l: SupportLearner): string {
  if (l.reason) return REASON[l.reason];
  if (l.stage === 'improved' && l.before && l.level && l.before !== l.level) return `${LEVEL[l.before].says} to ${LEVEL[l.level].says.toLowerCase()}`;
  if (l.stage === 'improved' || l.stage === 'kept') return l.level === 'demonstrating' || l.stage === 'kept' ? 'Shown in marked work' : 'Better in marked work';
  return l.stage === 'finished' ? 'No marked work on it since' : '';
}

/** What a parent has said of it at home, which marks nothing. */
export const familyWords = (l: SupportLearner): string => (l.family === 'helped' ? 'A parent helped at home' : l.family === 'seen' ? 'A parent has seen this' : '');

/** Those whose marked work says it helped, in words that claim no more than the work does. */
function helpedWords(s: Support): string {
  const helped = s.learners.filter((l) => l.stage === 'improved' || l.stage === 'kept');
  return `${helped.length} of ${s.learners.length} ${helped.every((l) => l.level === 'demonstrating') ? 'now show it' : 'did better'}`;
}

/** `n of m`, or the learner's own words where it was set for one. */
export function soFarWords(s: Support): string {
  const of = s.learners.length;
  const one = of === 1 ? learnerWords(s.learners[0]) : '';
  if (s.stage === 'needs_you') return one || `${needing(s).length} of ${of} need you`;
  if (s.stage === 'improved') return one || helpedWords(s);
  if (s.stage === 'kept') return one || `${s.kept} of ${of} still show it`;
  if (s.checked > 0) return `${s.checked} of ${of} checked`;
  return of === 1 ? (s.finished === 1 ? 'Study finished' : 'Study not finished') : `${s.finished} of ${of} finished`;
}

/** What comes next, by the school's own day: a day gone by is said to be due. */
export function nextWords(s: Support, today: string = schoolDay(new Date())): string {
  const again = (words: string) => (s.next_on < today ? `Show again, due ${day(s.next_on)}` : `${words} ${day(s.next_on)}`);
  const wanting = needing(s);
  switch (s.stage) {
    case 'needs_you':
      return wanting.length === 1 ? `Talk with ${firstName(wanting[0].name)}` : 'See who needs you';
    case 'in_progress':
      return s.due_on ? `Finish by ${day(s.due_on)}` : 'No day to finish by';
    case 'waiting':
      if (!s.review_on) return 'Mark work on it';
      return s.review_on < today ? `Check was due ${day(s.review_on)}` : `Check on ${day(s.review_on)}`;
    case 'improved':
      return s.next_on ? again('Show again on') : 'Nothing more to check';
    case 'kept':
      return s.next_on ? again('Next on') : 'Nothing more to check';
  }
}

/** "Set 20 Feb. Finish by 26 Feb. Check on 2 Mar." */
export const datesLine = (s: Support): string =>
  [`Set ${day(s.set_on)}`, s.due_on ? `Finish by ${day(s.due_on)}` : '', s.review_on ? `Check on ${day(s.review_on)}` : ''].filter(Boolean).join('. ') + '.';

/** What new support can be on: the open topic's outcomes, then every other topic, the ones to teach again first. */
export function supportTargets(topics: readonly Topic[], d: TopicDetail | null): Target[] {
  const rank = (t: Topic) => (t.band === 'reteach' ? 0 : t.tried > 0 ? 1 : 2);
  const whole = [...topics].sort((a, b) => rank(a) - rank(b)).map((t) => ({ key: `${t.id}:`, label: t.name, name: t.name, topic: t.id, outcome: null }));
  return d ? [...outcomeTargets(d), ...whole.filter((t) => t.topic !== d.id)] : whole;
}
