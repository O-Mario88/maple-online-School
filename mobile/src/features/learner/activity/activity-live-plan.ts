/**
 * The follow-up plan a teacher scheduled for a learner's assessed work, as the Follow-up tab lists it. The Go API
 * says what each item is, by when and how far the learner has got (follow_up_plan on the learner's activity); this
 * puts it in the design's words and gives each item the address it opens at.
 */
import type { LearnerActivity } from '@/features/learner/subjects/activity';
import { shortDayMonth } from '@/lib/format/dates';
import type { IconName } from '@/lib/icons';

import type { PlanItem } from './activity-page';

export type LearnerPlan = NonNullable<LearnerActivity['follow_up_plan']>;
export type LearnerPlanItem = LearnerPlan['items'][number];
type StudyKind = Exclude<LearnerPlanItem['kind'], 'task' | 'retention'>;

interface StudyLook {
  readonly icon: IconName;
  readonly name: string;
  readonly action: string;
  readonly href: (subjectKey: string, target: string) => string;
}

const libraryItem = (_: string, target: string): string => `/learn/library/${target}`;

const STUDY: Readonly<Record<StudyKind, StudyLook>> = {
  video: { icon: 'playFill', name: 'Video lesson', action: 'Watch lesson', href: libraryItem },
  book: { icon: 'book', name: 'Textbook', action: 'Open book', href: libraryItem },
  exercise: { icon: 'calculator', name: 'Exercise', action: 'Start practice', href: (key, target) => `/learn/subjects/${key}?tab=exercises&exercise=${target}` },
  squad: { icon: 'people', name: 'Study Squad', action: 'Open squad', href: (_, target) => `/learn/squads/${target}` },
};

const DONE: readonly LearnerPlanItem['status'][] = ['completed', 'submitted', 'assessed'];

const minutesOf = (item: LearnerPlanItem): string => (item.minutes ? `${item.minutes} min` : '');

function studyItem(key: string, item: LearnerPlanItem, kind: StudyKind, now: Date): PlanItem {
  const look = STUDY[kind];
  const done = DONE.includes(item.status);
  const due = !item.on || done ? '' : `${item.status === 'overdue' ? 'was due' : 'due'} ${shortDayMonth(item.on, now)}`;
  return {
    id: item.study ?? 0,
    study: item.study ?? undefined,
    icon: look.icon,
    thumb: null,
    title: item.title,
    meta: [look.name, minutesOf(item), due].filter(Boolean).join(' · '),
    note: '',
    state: done ? 'completed' : 'open',
    action: look.action,
    lockedText: '',
    href: item.target ? look.href(key, item.target) : '',
  };
}

const isCheck = (item: LearnerPlanItem): boolean => item.kind === 'task' || item.kind === 'retention';

/** An unseen task before its day: that a check is coming and when, not what it asks. A plan may have two. */
function closedCheck(item: LearnerPlanItem, at: number, now: Date): PlanItem {
  return {
    id: -1 - at,
    icon: 'clipboardCheck',
    thumb: null,
    title: at === 0 && item.kind === 'task' ? 'Independent check' : 'Second independent check',
    meta: ['New scenario', minutesOf(item)].filter(Boolean).join(' · '),
    note: '',
    state: 'locked',
    action: '',
    lockedText: item.on ? `Opens on ${shortDayMonth(item.on, now)}` : 'Not open yet',
    href: '',
  };
}

/**
 * The plan's study by day, then its check while that is still closed. A check that has opened is not here: it is
 * listed from the learner's follow-ups, which also say when it closes and how it went.
 */
export function planItemsOf(key: string, plan: LearnerPlan | null, now: Date): PlanItem[] {
  const byDay = [...(plan?.items ?? [])].sort((a, b) => (a.on || '9').localeCompare(b.on || '9'));
  const study = byDay.flatMap((item) => (item.kind === 'task' || item.kind === 'retention' ? [] : [studyItem(key, item, item.kind, now)]));
  const closed = byDay.filter(isCheck).flatMap((item, at) => (item.target ? [] : [closedCheck(item, at, now)]));
  return [...study, ...closed];
}

/** The first item the learner can still open is the next one; the others keep their place. */
export function withNext(items: readonly PlanItem[]): PlanItem[] {
  const at = items.findIndex((item) => item.state === 'open' && item.href !== '');
  return items.map((item, i) => (i === at ? { ...item, state: 'next' } : item));
}
