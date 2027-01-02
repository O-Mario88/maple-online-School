/** How a parent can help with the study a teacher set: the server's list as the Academics page's card reads it. */
import { dayLabel, type Moment, momentIso, momentLabel, momentOf, shortTitle } from '@/features/teacher/squads/squad-sessions';
import type { components } from '@/lib/api/schema';
import { schoolDay } from '@/lib/format/dates';

export type ApiHelp = components['schemas']['StudySupport'];
export type ApiSupport = ApiHelp['results'][number];

/** What was set at one time on the same thing, which a parent answers once. */
export interface HelpItem {
  readonly id: number;
  readonly subject: string;
  readonly topic: string;
  /** Where the child stood, who set what, and how long it takes. */
  readonly says: string;
  /** What to do at home, in the teacher's words where they wrote any. */
  readonly action: string;
  readonly facts: readonly { readonly label: string; readonly value: string }[];
  /** The child has done all of it, so there is no time left to set aside. */
  readonly finished: boolean;
  /** The time the family chose, while it is still to come. */
  readonly planned: string | null;
  /** The day this parent said they had seen it. */
  readonly seen: string | null;
  /** The day the family said they helped. */
  readonly done: string | null;
}

/** Cards shown before "Show more". */
export const HELP_SHOWN = 3;
export const HELP_NOTE_MAX = 500;
/** When most families are home. */
const EVENING = '19:00';
const DAY_MS = 86_400_000;

/** The learner has done their part; marked work afterwards says whether it helped. */
const FINISHED: readonly string[] = ['attempted', 'awaiting_marking'];

const listed = (names: readonly string[]): string => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);
const once = (words: readonly string[]): string[] => [...new Set(words.filter(Boolean))];

function itemOf(set: readonly ApiSupport[], child: string, now: Date): HelpItem {
  const [s] = set;
  const minutes = set.reduce((sum, x) => sum + x.effort_minutes, 0);
  const actions = set.flatMap((x) => x.actions).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const tried = actions.find((a) => a.action === 'tried');
  const seen = actions.find((a) => a.action === 'seen' && a.mine);
  const time = actions.find((a) => a.action === 'schedule')?.scheduled_for;
  const ahead = !tried && time && Date.parse(time) > now.getTime();
  const finished = set.filter((x) => FINISHED.includes(x.state)).length;
  const all = finished === set.length;
  const before = s.before_percent === null ? '' : `${child}’s last marked work on this was ${s.before_percent}%. `;
  return {
    id: s.id,
    subject: s.subject,
    topic: shortTitle(s.topic || s.skill),
    says: `${before}${s.teacher} set ${listed(once(set.map((x) => x.resource_title)).map((name) => `“${name}”`))}, about ${minutes} minutes.`,
    action: once(set.map((x) => x.parent_prompt)).join(' ') || (all ? `${child} has finished it. Marked work will show what changed.` : `Help set aside ${minutes} quiet minutes.`),
    facts: [
      ...(s.due_on ? [{ label: s.due_on < schoolDay(now) ? 'Was due' : 'Finish by', value: dayLabel(s.due_on) }] : []),
      { label: 'Done so far', value: `${finished} of ${set.length}` },
      ...(s.review_on ? [{ label: 'Checked again', value: dayLabel(s.review_on) }] : []),
    ],
    finished: all,
    planned: ahead ? momentLabel(momentOf(time), now) : null,
    seen: seen ? dayLabel(schoolDay(seen.at)) : null,
    done: tried ? dayLabel(schoolDay(tried.at)) : null,
  };
}

export function helpItems(list: readonly ApiSupport[], child: string, now: Date): readonly HelpItem[] {
  const sets = new Map<string, readonly ApiSupport[]>();
  for (const s of list) sets.set(s.set_together, [...(sets.get(s.set_together) ?? []), s]);
  const items = [...sets.values()].map((set) => itemOf(set, child, now));
  // What the family helped with, or the child finished, waits for the next check: it stands after what still needs them.
  const settled = (i: HelpItem) => i.done !== null || i.finished;
  return [...items.filter((i) => !settled(i)), ...items.filter(settled)];
}

export interface Better {
  readonly title: string;
  readonly says: string;
}

/** What marked work shows the child doing better in, and when they are asked to show it once more. */
export function betterOf(b: ApiHelp['improved'][number], child: string, now: Date): Better {
  const topic = shortTitle(b.skill);
  const title = b.before === null || b.after === null ? topic : `${topic}: ${b.before}% to ${b.after}%`;
  const next = b.kept ? ` ${child} has shown it again since.` : b.next_on >= schoolDay(now) ? ` ${child} will show it once more on ${dayLabel(b.next_on)}.` : '';
  return { title, says: `Checked on ${dayLabel(b.checked_on)}.${next}` };
}

/** This evening, or tomorrow's once it has passed. */
export function firstHelpTime(now: Date): Moment {
  const today = { day: schoolDay(now), time: EVENING };
  return isAhead(today, now) ? today : { day: schoolDay(new Date(now.getTime() + DAY_MS)), time: EVENING };
}

export const isAhead = (m: Moment, now: Date): boolean => Date.parse(momentIso(m)) > now.getTime();
