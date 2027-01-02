/**
 * One squad's own workspace as data (Edwin's specification of 24 Dec 2026, screens 04, 05, 09 and 10, which have no
 * picture): what the squad is for, its discussion, its members, what it studies from, whether its learners now do
 * better on their own, and its settings. Pure: no colours, no fetching.
 */
import type { SquadPage } from '@/features/learner/squad/useSquad';
import { shortDate } from '@/lib/format/dates';

import { type NewSquad, type RosterLearner, SQUAD_MAX, SQUAD_MIN } from './squad-forms';
import type { Person } from './squads-page';

export const ROOM_TABS = [
  { key: 'overview', label: 'Overview' },
  { key: 'discussion', label: 'Discussion' },
  { key: 'members', label: 'Members' },
  { key: 'resources', label: 'Resources' },
  { key: 'progress', label: 'Progress' },
  { key: 'settings', label: 'Settings' },
] as const;
export type RoomTab = (typeof ROOM_TABS)[number]['key'];
export const roomTabOf = (raw: string | string[] | undefined): RoomTab => ROOM_TABS.find((t) => t.key === raw)?.key ?? 'overview';

export interface RoomMessage {
  readonly id: number;
  /** The id of the learner who wrote it, where the names of a squad can be alike. */
  readonly learner?: string;
  readonly by: Person;
  readonly teacher: boolean;
  /** YYYY-MM-DD. */
  readonly day: string;
  readonly time: string;
  readonly text: string;
  readonly file: string;
  /** The pages of working sent with it, which a moderator opens before the squad may. */
  readonly pages?: readonly SquadPage[];
  /** Held messages wait for a moderator; removed ones stay readable to moderators and can be restored. */
  readonly state: 'shown' | 'held' | 'removed';
  readonly pinned: boolean;
  /** The teacher says the explanation is right. */
  readonly verified: boolean;
  /** What the teacher wrote to put a mistake right; '' where there is none. */
  readonly correction: string;
}

/** The thread as the teacher reads it: pinned messages first, then the rest in the order they were said. */
export function shownThread(messages: readonly RoomMessage[]): readonly RoomMessage[] {
  const top = (m: RoomMessage) => m.pinned && m.state === 'shown';
  return [...messages.filter(top), ...messages.filter((m) => !top(m))];
}

export const ROLES = ['Coordinator', 'Researcher', 'Analyst', 'Presenter', 'Reviewer'] as const;
export const MUTE_DAYS = [1, 3, 7] as const;

export interface RoomMember extends RosterLearner {
  /** What the learner looks after in the squad; '' for none. */
  readonly role: string;
  /** The last day the learner can't write, YYYY-MM-DD; '' when not muted. */
  readonly mutedUntil: string;
}

export const isMuted = (m: Pick<RoomMember, 'mutedUntil'>, today: string): boolean => m.mutedUntil !== '' && m.mutedUntil >= today;

/** Who can still join: learners of the class outside the squad, and nobody once it is full. */
export function addable(roster: readonly RosterLearner[], members: readonly Pick<RoomMember, 'id'>[], max: number): readonly RosterLearner[] {
  if (members.length >= max) return [];
  return roster.filter((l) => !members.some((m) => m.id === l.id));
}

export type ResourceKind = 'book' | 'video' | 'lesson' | 'paper';
export const RESOURCE_LABEL: Readonly<Record<ResourceKind, string>> = { book: 'Book', video: 'Video', lesson: 'Previous lesson', paper: 'Past paper' };

export interface Resource {
  readonly id: string;
  readonly kind: ResourceKind;
  readonly title: string;
  readonly detail: string;
}

/** A piece of work one learner did, and how much help they had: only work done alone shows what they can do. */
export interface IndependentMark {
  readonly task: string;
  readonly marks: number;
  readonly max: number;
  readonly support: 'alone' | 'helped' | 'unknown';
}

/** How a learner took part in the squad. It is shown beside their marks and is never one. */
export interface TookPart {
  /** Messages that stand: none a teacher took down or is holding. */
  readonly messages: number;
  /** Their own parts of the squad's group work. */
  readonly partsDone: number;
  readonly partsGiven: number;
}

export const partSays = ({ messages, partsDone, partsGiven }: TookPart): { readonly messages: string; readonly parts: string } => ({
  messages: messages === 0 ? 'No messages' : `${messages} ${messages === 1 ? 'message' : 'messages'}`,
  parts: partsGiven === 0 ? 'None given' : `${partsDone} of ${partsGiven} handed in`,
});

export interface ProgressRow extends Person {
  readonly id: string;
  /** The last work on the squad's topic before it began, and the latest since; null while there is none. */
  readonly before: IndependentMark | null;
  readonly after: IndependentMark | null;
  readonly took: TookPart;
}

export interface Change {
  /** `waiting`: one of the two is missing. `unlike`: one was not done alone, so they can't be compared. */
  readonly kind: 'up' | 'same' | 'down' | 'waiting' | 'unlike';
  /** Percentage points gained or lost. */
  readonly points: number | null;
}

export const shareOf = (m: IndependentMark): number => Math.round((m.marks / m.max) * 100);

export function changeOf({ before, after }: ProgressRow): Change {
  if (!before || !after) return { kind: 'waiting', points: null };
  if (before.support !== 'alone' || after.support !== 'alone') return { kind: 'unlike', points: null };
  const points = shareOf(after) - shareOf(before);
  return { kind: points > 0 ? 'up' : points < 0 ? 'down' : 'same', points };
}

/** How many did better among those who can be compared; the others are counted apart, never as no progress. */
export function progressSummary(rows: readonly ProgressRow[]): { readonly better: number; readonly compared: number; readonly waiting: number; readonly unlike: number } {
  const kinds = rows.map((r) => changeOf(r).kind);
  const count = (...of: readonly Change['kind'][]) => kinds.filter((k) => of.includes(k)).length;
  return { better: count('up'), compared: count('up', 'same', 'down'), waiting: count('waiting'), unlike: count('unlike') };
}

export interface RoomSettings extends Pick<NewSquad, 'name' | 'description' | 'objective' | 'max' | 'start' | 'end' | 'coModerator' | 'rules' | 'video' | 'groupWork'> {
  /** Whether learners may attach files. */
  readonly attachments: boolean;
}

/** The first thing wrong with the settings; '' when they can be saved. `taken` is the other squads' names. */
export function settingsProblem(s: RoomSettings, members: number, taken: readonly string[]): string {
  const name = s.name.trim();
  if (!name) return 'Give the squad a name.';
  if (taken.some((t) => t.toLowerCase() === name.toLowerCase())) return `There is already a squad called ${name}.`;
  if (!s.objective.trim()) return 'Say what the squad is for.';
  if (s.max === null) return `A squad has from ${SQUAD_MIN} to ${SQUAD_MAX} learners.`;
  if (s.max < members) return `The squad has ${members} learners. Its maximum can’t be less.`;
  if (!s.start) return 'Give the day the squad starts.';
  if (s.end && s.end <= s.start) return 'The squad ends after it starts.';
  if (!s.rules.trim()) return 'Write the discussion rules.';
  return '';
}

/** The longest purpose or alternative the server keeps, and how long an invitation may wait: a week unless the teacher says. */
export const INVITE_MAX = 500;
const ANSWER_DAYS = 7;
const ANSWER_DAYS_MAX = 60;

export interface Invited {
  readonly learner: string;
  /** `expired`: nobody answered in time. */
  readonly status: 'open' | 'accepted' | 'declined' | 'withdrawn' | 'expired';
  /** The last day to answer, YYYY-MM-DD. */
  readonly by: string;
}

/** What the teacher sends the learners they ask into the squad. */
export interface Invitation {
  readonly learners: readonly string[];
  readonly purpose: string;
  readonly instead: string;
  readonly by: string;
}

/** The day so many days on, YYYY-MM-DD. */
export const daysOn = (day: string, days: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
export const answerDays = (today: string): { readonly usual: string; readonly last: string } => ({ usual: daysOn(today, ANSWER_DAYS), last: daysOn(today, ANSWER_DAYS_MAX) });

/** The last time a learner was asked; `invited` has the latest first. */
export const latestInvitation = (invited: readonly Invited[], learner: string): Invited | undefined => invited.find((i) => i.learner === learner);

/** What the teacher reads beside a learner who is not in the squad; '' for one never asked, or whose invitation was taken back. */
export function inviteSays(i: Invited | undefined): string {
  if (!i || i.status === 'withdrawn') return '';
  if (i.status === 'open') return `Invited. They can answer until ${shortDate(`${i.by}T12:00:00`)}.`;
  if (i.status === 'declined') return 'Said no. You can ask again.';
  return i.status === 'expired' ? 'Didn’t answer in time.' : 'Said yes, and is no longer in the squad.';
}

/** The longest word the server keeps with a "not now". */
export const WORD_MAX = 300;

/** A learner of the class asking to join; `asked` is when, in words. */
export interface AsksToJoin {
  readonly id: number;
  readonly learner: string;
  readonly name: string;
  readonly face: Person['face'];
  readonly asked: string;
}

export interface SquadRoom {
  readonly squad: string;
  /** The learners asked into it, the latest first. */
  readonly invited: readonly Invited[];
  /** The learners waiting for the teacher's answer, the first to ask first. */
  readonly asking: readonly AsksToJoin[];
  readonly settings: RoomSettings;
  readonly outcomes: readonly string[];
  readonly members: readonly RoomMember[];
  readonly messages: readonly RoomMessage[];
  readonly resources: readonly Resource[];
  /** What the teacher can still give the squad. */
  readonly library: readonly Resource[];
  readonly progress: readonly ProgressRow[];
}

/** What the teacher does in one squad. Each settles when it is stored, and rejects with why where it is refused. */
export interface RoomActions {
  readonly post: (text: string, pinned: boolean) => Promise<void>;
  readonly pin: (message: number, on: boolean) => Promise<void>;
  readonly verify: (message: number, on: boolean) => Promise<void>;
  readonly correct: (message: number, correction: string) => Promise<void>;
  /** Hide a message from the squad, or send it to the school's safeguarding lead, with the private note that says why. */
  readonly remove: (message: number, note: string) => Promise<void>;
  readonly escalate: (message: number, note: string) => Promise<void>;
  readonly restore: (message: number) => Promise<void>;
  /** Stop a learner writing for some days; 0 lets them write again. */
  readonly mute: (member: string, days: number) => Promise<void>;
  readonly setRole: (member: string, role: string) => Promise<void>;
  readonly add: (learners: readonly string[]) => Promise<void>;
  /** Ask learners in. They join only when they say yes. */
  readonly invite: (invitation: Invitation) => Promise<void>;
  /** Add a learner who asked to join, or tell them not now. */
  readonly letIn: (request: number) => Promise<void>;
  readonly notNow: (request: number, word: string) => Promise<void>;
  readonly drop: (member: string) => Promise<void>;
  readonly transfer: (member: string, to: string) => Promise<void>;
  readonly giveResource: (id: string) => Promise<void>;
  readonly takeResource: (id: string) => Promise<void>;
  readonly save: (settings: RoomSettings) => Promise<void>;
  /** End the squad: the chat closes, learners no longer see it, and its record is kept. */
  readonly end: (reason: string) => Promise<void>;
}
