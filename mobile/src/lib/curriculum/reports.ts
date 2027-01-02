/**
 * Progress for parents and next steps for teachers (docs/curriculum-cbc.md, 7d; specification §32, §53, §88): the
 * words for a parent's Academics page and a teacher's Learners page. A parent reads their child's own progress in plain
 * language, the four measures kept apart as on the child's page; a teacher reads which learners need support on each
 * outcome and what can help. Nobody is ranked or compared, and no figure is turned into a score.
 */
import type { BadgeTone } from '@/components/ui';
import type { components } from '@/lib/api/schema';
import { dueLabel } from '@/lib/format/dates';

import { KIND_LABELS, measureLines, skillLevelsLine, type Measures, type MeasureLine, type Recommendation } from './progress';

export type ParentProgress = components['schemas']['ParentProgress'];
export type ChildReport = ParentProgress['children'][number];
export type ChildWork = ChildReport['work'][number];
export type ClassSupport = components['schemas']['ClassSupport'];
export type OutcomeSupport = ClassSupport['outcomes'][number];
export type LearnerSupport = ClassSupport['to_support'][number];
export type ActivityCompletion = ClassSupport['activities'][number];

type Badge = { label: string; tone: BadgeTone };

/** Said once above a child's report, so no figure is read as a mark. */
export const PARENT_NOTE =
  'What your child’s teachers have recorded and what your child has done on Maple. These are not marks, and your child is never compared with anyone else.';

/** Said once above a class's next steps. */
export const TEACHER_NOTE =
  'From the levels teachers last assessed and the learners’ own practice. Learners are grouped by what they need, never ranked.';

const ABOUT: Readonly<Record<MeasureLine['key'], (name: string) => string>> = {
  coverage: (n) => `Resources and lessons on ${n}’s topics that ${n} opened or attended`,
  activities: (n) => `Activities of Integration, projects and practicals ${n} handed in`,
  practice: (n) => `Exercises ${n} tried, read by their best checked try`,
  outcomes: (n) => `Learning outcomes by the level ${n}’s teachers last assessed`,
};

/** The four measures as the child's own page shows them, said of the child by their first name. */
export function parentMeasureLines(m: Measures, name: string): MeasureLine[] {
  return measureLines(m).map((l) => ({ ...l, about: ABOUT[l.key](name) }));
}

/** The learner-facing reading of written answers they have not checked yet, said of the child instead. */
const UNCHECKED = 'Check your written answers to see how it reads';

const lowerFirst = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);

/** A subject's four measures on one line, each apart: "Practice: 1 of 2 tried, 1 developing · …". */
export function subjectLine(m: Measures, name: string): string {
  return measureLines(m)
    .map((l) => {
      if (l.ratio === null) return `${l.title}: none yet`;
      const detail = l.detail === UNCHECKED ? `waiting for ${name} to check their written answers` : lowerFirst(l.detail);
      return `${l.title}: ${l.value}, ${detail}`;
    })
    .join(' · ');
}

const WORK_BADGES: Readonly<Record<ChildWork['state'], Badge>> = {
  handed_in: { label: 'Handed in, waiting for the teacher', tone: 'accent' },
  assessed: { label: 'Assessed', tone: 'good' },
};

export function workBadge(state: ChildWork['state']): Badge {
  return WORK_BADGES[state];
}

/** "Activity of Integration · Mathematics", and once assessed the levels its criteria reached. */
export function workLine(w: ChildWork): string {
  const levels = w.state === 'assessed' && w.levels ? skillLevelsLine(w.levels) : null;
  return [KIND_LABELS[w.kind] ?? 'Activity', w.subject_name, levels].filter(Boolean).join(' · ');
}

const REASONS: Readonly<Record<Recommendation['reason'], string>> = {
  study_set: 'Their teacher set study on this',
  further_practice: 'Their teacher recommends more practice on this',
  developing: 'Developing: more practice will help',
  practice_gap: 'Their practice on this shows a gap',
  marked_below: 'Their last assignment on this lost marks',
  practice_developing: 'Their practice on this is part of the way there',
  go_further: 'They have shown this well and can try harder work',
  move_on: 'Their work so far is shown well and they can start this',
};

/** Why an outcome needs support, said to a parent. */
export function supportReason(reason: Recommendation['reason']): string {
  return REASONS[reason];
}

const counted = (parts: readonly [number, string][]): string =>
  parts
    .filter(([n]) => n > 0)
    .map(([n, words]) => `${n} ${words}`)
    .join(' · ');

/** "1 further practice recommended · 1 developing · 3 demonstrating competency · 2 not yet assessed". */
export function outcomeSupportLine(o: OutcomeSupport): string {
  return counted([
    [o.further_practice.length, 'further practice recommended'],
    [o.developing.length, 'developing'],
    [o.practice_gap.length, 'with a practice gap'],
    [o.demonstrating, 'demonstrating competency'],
    [o.not_assessed, 'not yet assessed'],
  ]);
}

/** What can help the learners on an outcome: its exercise, else writing one, then its topic's activity. */
export function nextSteps(o: OutcomeSupport): string[] {
  const steps = [o.exercise ? `Ask them to try the exercise “${o.exercise.title}”` : `No exercise on this outcome yet: write one for ${o.topic_name}`];
  if (o.activity) steps.push(`Work with them through the ${KIND_LABELS[o.activity.kind ?? ''] ?? 'activity'} “${o.activity.title}”`);
  return steps;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "1 outcome developing · 1 piece of work returned · 2 not handed in". */
export function learnerSupportLine(l: LearnerSupport): string {
  return [
    l.further_practice > 0 ? `${plural(l.further_practice, 'outcome', 'outcomes')} with further practice recommended` : '',
    l.developing > 0 ? `${plural(l.developing, 'outcome', 'outcomes')} developing` : '',
    l.practice_gap > 0 ? plural(l.practice_gap, 'practice gap', 'practice gaps') : '',
    l.returned > 0 ? `${plural(l.returned, 'piece', 'pieces')} of work returned` : '',
    l.not_handed_in > 0 ? `${l.not_handed_in} not handed in` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/** "1 of 4 handed in · Due Thu 10 Dec". */
export function completionLine(a: Pick<ActivityCompletion, 'learners' | 'handed_in' | 'due_at'>, now: Date = new Date()): string {
  return [`${a.handed_in} of ${a.learners} handed in`, dueLabel(a.due_at, now)].filter(Boolean).join(' · ');
}

/** The longest note the learner's intervention history keeps. */
const MAX_NOTE = 2000;

/** The note a teacher's follow-up leaves in the learner's intervention history: the outcome and the first next step. */
export function supportNote(o: OutcomeSupport, learner: string): string {
  const code = o.outcome.code ? `outcome ${o.outcome.code}: ` : '';
  return `Follow-up for ${learner} on ${o.topic_name}, ${code}${o.outcome.description}. Next: ${nextSteps(o)[0]}.`.slice(0, MAX_NOTE);
}
