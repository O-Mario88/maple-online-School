/** How a parent can help with the study a teacher set: the server's list as the Academics page's card reads it. */
import { dayLabel, type Moment, momentIso, momentLabel, momentOf, shortTitle } from '@/features/teacher/squads/squad-sessions';
import type { components } from '@/lib/api/schema';
import { schoolDay } from '@/lib/format/dates';

export type ApiSupport = components['schemas']['StudySupport']['results'][number];

export interface HelpItem {
  readonly id: number;
  readonly title: string;
  /** The exercise, book or video that was set. */
  readonly set: string;
  /** What to do at home, in the teacher's words. */
  readonly action: string;
  readonly facts: string;
  /** The time the family chose, while it is still to come. */
  readonly planned: string | null;
  /** The day they said they did it. */
  readonly done: string | null;
}

/** Tasks shown before "Show more". */
export const HELP_SHOWN = 3;
export const HELP_NOTE_MAX = 500;
/** When most families are home. */
const EVENING = '19:00';
const DAY_MS = 86_400_000;

/** What the due day is a day for, by the kind of thing set. */
const DUE_WORDS: Readonly<Record<string, string>> = { exercise: 'Practice', past_paper: 'Practice', library_item: 'Reading' };

function dueWords(kind: string, day: string, now: Date): string | null {
  if (!day) return null;
  const what = DUE_WORDS[kind];
  const past = day < schoolDay(now);
  if (!what) return `${past ? 'Was due' : 'Due'} ${dayLabel(day)}`;
  return `${what} ${past ? 'was due' : 'due'} ${dayLabel(day)}`;
}

function itemOf(s: ApiSupport, now: Date): HelpItem {
  const latest = [...s.actions].reverse();
  const tried = latest.find((a) => a.action === 'tried');
  const time = latest.find((a) => a.action === 'schedule')?.scheduled_for;
  const ahead = !tried && time && Date.parse(time) > now.getTime();
  return {
    id: s.id,
    title: `${s.subject}: ${shortTitle(s.skill)}`,
    set: s.resource_title,
    action: s.home_action,
    facts: [s.resource_title, `About ${s.effort_minutes} minutes`, dueWords(s.resource_kind, s.due_on, now), `Set by ${s.teacher}`].filter(Boolean).join(' · '),
    planned: ahead ? momentLabel(momentOf(time), now) : null,
    done: tried ? dayLabel(schoolDay(tried.at)) : null,
  };
}

export const helpItems = (list: readonly ApiSupport[], now: Date): readonly HelpItem[] => list.map((s) => itemOf(s, now));

/** This evening, or tomorrow's once it has passed. */
export function firstHelpTime(now: Date): Moment {
  const today = { day: schoolDay(now), time: EVENING };
  return isAhead(today, now) ? today : { day: schoolDay(new Date(now.getTime() + DAY_MS)), time: EVENING };
}

export const isAhead = (m: Moment, now: Date): boolean => Date.parse(momentIso(m)) > now.getTime();
