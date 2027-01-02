/** What a teacher set, for whom, where it stands and what comes next, in words. */
import type { components } from '@/lib/api/schema';
import type { Band } from '@/lib/bands';
import { schoolDay, schoolTime, shortDayMonth } from '@/lib/format/dates';
import { countOf } from '@/lib/plural';

import type { WorkResult } from './results-data';

export type Support = components['schemas']['SupportLine'];
export type SupportLearner = Support['learners'][number];
type Stage = Support['stage'] | SupportLearner['stage'];

const LEVEL: Readonly<Record<Exclude<SupportLearner['level'], ''>, string>> = { demonstrating: 'Shown', developing: 'Nearly there', further_practice: 'Needs practice' };

/** A stage in words, and the colour it shares with the suggestions. */
export const STAGE: Readonly<Record<Stage, { readonly says: string; readonly band: Band }>> = {
  needs_you: { says: 'Needs you', band: 'reteach' },
  waiting: { says: 'Waiting for the check', band: 'practice' },
  finished: { says: 'Finished the study', band: 'practice' },
  in_progress: { says: 'In progress', band: 'carry_on' },
  improved: { says: 'Improved', band: 'ready' },
  kept: { says: 'Kept', band: 'ready' },
};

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
  if (l.stage === 'improved' && l.before && l.level && l.before !== l.level) return `${LEVEL[l.before]} to ${LEVEL[l.level].toLowerCase()}`;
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

/** What was set on the work's own outcomes and topics since it was given: the follow-up these results led to. */
export function supportFrom(d: WorkResult, all: readonly Support[]): Support[] {
  const since = schoolDay(new Date(d.set_at));
  const on = (s: Support) =>
    s.outcome_id === null ? d.topics.includes(s.topic) || d.questions.some((q) => q.topic_id !== null && q.topic_id === s.topic_id) : d.questions.some((q) => q.outcome_id === s.outcome_id || (q.outcome_id === null && q.topic_id === s.topic_id));
  return all.filter((s) => s.subject === d.subject && s.set_on >= since && on(s));
}
