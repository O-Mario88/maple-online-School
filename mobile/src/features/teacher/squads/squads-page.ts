/**
 * The teacher's Study Squads page as data: the class's squads and their chat, what waits for a moderator, the squads'
 * group work, a live session and the activity log. The page draws this whether it came from the sample or the Go API.
 * Pure: no colours, no fetching.
 */
import type { SquadPage } from '@/features/learner/squad/useSquad';
import type { Picture } from '@/components/picture';
import { designClock, MONTH_SHORT } from '@/lib/format/dates';

import type { ClassOffer } from './from-class';
import type { RoomActions, SquadRoom } from './squad-room';
import type { GroupMethod, NewSquad, ProposedGroup, Roster } from './squad-forms';
import type { NewSession, PlannedSession, SessionSummary, SessionTimes } from './squad-sessions';

export const PAGE_TABS = [
  { key: 'squads', label: 'My squads' },
  { key: 'moderation', label: 'Moderation' },
  { key: 'work', label: 'Group work' },
  { key: 'live', label: 'Live sessions' },
  { key: 'log', label: 'Activity log' },
] as const;
export type PageTab = (typeof PAGE_TABS)[number]['key'];

export function tabOf(raw: string | string[] | undefined): PageTab {
  return PAGE_TABS.find((t) => t.key === raw)?.key ?? 'squads';
}

export type ChatState = 'open' | 'paused' | 'closed';
export const CHAT_LABEL: Readonly<Record<ChatState, string>> = { open: 'Open', paused: 'Paused', closed: 'Closed' };

/** The picture on a squad's tile, by what it studies. */
export type SquadMark = 'calculator' | 'algebra' | 'geometry' | 'fraction' | 'chart' | 'survey' | 'layout' | 'book';

export interface Person {
  readonly name: string;
  readonly face: Picture | null;
}

/** What a squad needs before its chat may open, as the server found it. */
export interface ChatSetup {
  readonly classActive: boolean;
  readonly learnersVerified: boolean;
  /** The teacher who moderates; '' while nobody does. */
  readonly moderator: string;
  readonly rulesSet: boolean;
  readonly reporting: boolean;
  readonly serverModeration: boolean;
  readonly permissions: boolean;
}

export interface Squad {
  readonly id: string;
  readonly name: string;
  readonly topic: string;
  readonly mark: SquadMark;
  readonly members: readonly (Person & { readonly id?: string })[];
  readonly chat: ChatState;
  readonly setup: ChatSetup;
}

export interface SetupStep {
  readonly key: keyof ChatSetup | 'activated';
  readonly label: string;
  readonly done: boolean;
}

/** The eight things Edwin requires before a squad's chat opens; the last is the teacher opening it. */
export function setupSteps(squad: Squad): readonly SetupStep[] {
  const s = squad.setup;
  const n = squad.members.length;
  return [
    { key: 'classActive', label: 'Class is active', done: s.classActive },
    { key: 'learnersVerified', label: `${n} ${n === 1 ? 'learner' : 'learners'} verified`, done: s.learnersVerified },
    { key: 'rulesSet', label: 'Class rules set', done: s.rulesSet },
    { key: 'reporting', label: 'Learners can report a problem', done: s.reporting },
    { key: 'serverModeration', label: 'Messages are checked before they are shown', done: s.serverModeration },
    { key: 'permissions', label: 'Only members can read and write', done: s.permissions },
    { key: 'moderator', label: s.moderator ? `${s.moderator} moderates` : 'Assign a moderator', done: s.moderator !== '' },
    { key: 'activated', label: 'Open the chat', done: squad.chat !== 'closed' },
  ];
}

/** Whether everything but the opening itself is done. */
export const readyToOpen = (squad: Squad): boolean => setupSteps(squad).every((step) => step.done || step.key === 'activated');

/** The three lines the dashboard's card shows: the learners, the rules and the moderator, or whichever step is missing. */
export function setupSummary(squad: Squad): readonly SetupStep[] {
  const steps = setupSteps(squad).filter((s) => s.key !== 'activated');
  const missing = steps.filter((s) => !s.done);
  const met = steps.filter((s) => s.done && (s.key === 'learnersVerified' || s.key === 'rulesSet'));
  return [...met, ...missing];
}

/** The first squad whose chat is closed: the one the dashboard asks the teacher to finish. */
export const toSetUp = (squads: readonly Squad[]): Squad | null => squads.find((s) => s.chat === 'closed') ?? null;

export type ChatFilter = 'all' | ChatState;

const has = (words: string, ...parts: readonly string[]): boolean => parts.join(' ').toLowerCase().includes(words.trim().toLowerCase());

export function findSquads(squads: readonly Squad[], words: string, chat: ChatFilter): readonly Squad[] {
  return squads.filter((s) => (chat === 'all' || s.chat === chat) && has(words, s.name, s.topic, ...s.members.map((m) => m.name)));
}

export type CaseKind = 'report' | 'link' | 'file';
export const CASE_LABEL: Readonly<Record<CaseKind, string>> = { report: 'Learner report', link: 'Link held for review', file: 'Shared file' };
/** What a decision is about, in the words of its three choices. */
export const CASE_THING: Readonly<Record<CaseKind, string>> = { report: 'message', link: 'link', file: 'file' };

export interface ThreadMessage {
  readonly id: number;
  readonly by: Person;
  readonly time: string;
  readonly text: string;
  /** The pages of working sent with it, for the moderator to look at. */
  readonly pages?: readonly SquadPage[];
  /** The message the case is about. */
  readonly reported: boolean;
}

export type Decision = 'keep' | 'remove' | 'escalate';

export interface ModerationCase {
  readonly id: string;
  readonly kind: CaseKind;
  readonly squad: string;
  /** The squad's name, for one that has ended and is no longer listed. */
  readonly squadName?: string;
  /** What was reported or held: "Unkind language", "External link", a file's name. */
  readonly about: string;
  readonly ago: string;
  readonly thread: readonly ThreadMessage[];
  /** Null while the case waits. */
  readonly decided: { readonly decision: Decision; readonly note: string; readonly by: string } | null;
}

export type CaseView = 'waiting' | 'resolved';
export type CaseFilter = 'all' | CaseKind;

export const waiting = (cases: readonly ModerationCase[]): readonly ModerationCase[] => cases.filter((c) => c.decided === null);

export function findCases(cases: readonly ModerationCase[], squads: readonly Squad[], view: CaseView, kind: CaseFilter, words: string): readonly ModerationCase[] {
  return cases.filter((c) => (c.decided === null) === (view === 'waiting') && (kind === 'all' || c.kind === kind) && has(words, CASE_LABEL[c.kind], c.about, squadNameOf(squads, c)));
}

/** Messages before and after the one a case is about; the whole thread opens on its own. */
const CONTEXT = 1;
export function contextOf(c: ModerationCase): readonly ThreadMessage[] {
  const at = c.thread.findIndex((m) => m.reported);
  return at < 0 ? c.thread : c.thread.slice(Math.max(0, at - CONTEXT), at + CONTEXT + 1);
}

export const DECISIONS: readonly Decision[] = ['keep', 'remove', 'escalate'];

export function decisionLabel(decision: Decision, kind: CaseKind): string {
  if (decision === 'escalate') return 'Escalate';
  return `${decision === 'keep' ? 'Keep' : 'Remove'} ${CASE_THING[kind]}`;
}

/** What a decision does, said before the teacher confirms it. */
export function decisionEffect(decision: Decision, kind: CaseKind): string {
  const thing = CASE_THING[kind];
  if (decision === 'keep') return kind === 'report' ? 'The message stays in the discussion.' : `The squad can open this ${thing}.`;
  if (decision === 'remove') return `The squad no longer sees this ${thing}. Moderators can still read it, and it can be restored.`;
  return 'Your school’s safeguarding lead is told and can read this case. The message stays hidden until they decide.';
}

export type TaskStatus = 'draft' | 'in_progress' | 'submitted' | 'marked';
export const TASK_LABEL: Readonly<Record<TaskStatus, string>> = { draft: 'Draft', in_progress: 'In progress', submitted: 'Submitted', marked: 'Marked' };

export interface Contribution {
  /** The learner's id, where the names of a squad can be alike. */
  readonly learner?: string;
  readonly by: Person;
  readonly role: string;
  /** What the learner handed in as their own part; '' while it is awaited. */
  readonly evidence: string;
  /** Everything the learner wrote about their part, where `evidence` is the start of it. */
  readonly words?: string;
  readonly reminded: boolean;
}

export interface GroupTask {
  readonly id: string;
  readonly title: string;
  readonly squad: string;
  readonly mark: SquadMark;
  readonly status: TaskStatus;
  /** The day it is due, YYYY-MM-DD; '' for a draft with none. */
  readonly due: string;
  readonly brief: string;
  /** The squad's one submission; '' until it is handed in. */
  readonly file: string;
  /** What the squad wrote in it, where it was written in Maple. */
  readonly report?: string;
  readonly parts: readonly Contribution[];
}

export type TaskFilter = 'all' | TaskStatus;

export function findTasks(tasks: readonly GroupTask[], squads: readonly Squad[], status: TaskFilter, words: string): readonly GroupTask[] {
  return tasks.filter((t) => (status === 'all' || t.status === status) && has(words, t.title, squadOf(squads, t.squad)?.name ?? ''));
}

export function received(task: GroupTask): { readonly done: number; readonly of: number; readonly percent: number } {
  const done = task.parts.filter((p) => p.evidence !== '').length;
  const of = task.parts.length;
  return { done, of, percent: of === 0 ? 0 : Math.round((done / of) * 100) };
}

export interface LivePerson {
  readonly by: Person;
  readonly picture: Picture | null;
  readonly host: boolean;
  readonly muted: boolean;
  readonly speaking: boolean;
  readonly hand: boolean;
}

export interface LiveMessage {
  readonly id: number;
  readonly by: Person;
  readonly teacher: boolean;
  readonly time: string;
  readonly text: string;
  readonly file: string;
}

export interface LiveSession {
  readonly title: string;
  readonly squad: string;
  readonly clock: string;
  readonly pinned: string;
  /** The group task the session works on; '' where it has none. */
  readonly task: string;
  readonly people: readonly LivePerson[];
  readonly messages: readonly LiveMessage[];
}

/** Two letters for somebody whose camera is off: "Samuel O." is SO. */
export function initialsOf(name: string): string {
  const words = name.replace(/^(Mr|Mrs|Ms|Miss|Dr)\.? /, '').split(/\s+/).filter(Boolean);
  return words.slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join('');
}

export type LogKind = 'session_ended' | 'file_shared' | 'chat_paused' | 'chat_opened' | 'chat_closed' | 'task_submitted' | 'task_assigned' | 'member_added' | 'member_removed' | 'squad_created' | 'case_decided' | 'message_removed' | 'message_restored' | 'member_muted' | 'member_unmuted' | 'settings_changed' | 'squad_ended';
export type LogGroup = 'moderation' | 'members' | 'work' | 'sessions' | 'files';

export const LOG_LABEL: Readonly<Record<LogKind, string>> = {
  session_ended: 'Live session ended',
  file_shared: 'File shared',
  chat_paused: 'Chat paused',
  chat_opened: 'Chat opened',
  chat_closed: 'Chat closed',
  task_submitted: 'Project submitted',
  task_assigned: 'Task assigned',
  member_added: 'Member added',
  member_removed: 'Member removed',
  squad_created: 'Squad created',
  case_decided: 'Case decided',
  message_removed: 'Message removed',
  message_restored: 'Message restored',
  member_muted: 'Member muted',
  member_unmuted: 'Member unmuted',
  settings_changed: 'Settings changed',
  squad_ended: 'Squad ended',
};

export const LOG_GROUP: Readonly<Record<LogKind, LogGroup>> = {
  session_ended: 'sessions',
  file_shared: 'files',
  chat_paused: 'moderation',
  chat_opened: 'moderation',
  chat_closed: 'moderation',
  task_submitted: 'work',
  task_assigned: 'work',
  member_added: 'members',
  member_removed: 'members',
  squad_created: 'members',
  case_decided: 'moderation',
  message_removed: 'moderation',
  message_restored: 'moderation',
  member_muted: 'moderation',
  member_unmuted: 'moderation',
  settings_changed: 'members',
  squad_ended: 'members',
};

export const LOG_GROUP_LABEL: Readonly<Record<LogGroup, string>> = { moderation: 'Moderation', members: 'Membership', work: 'Group work', sessions: 'Live sessions', files: 'Files' };

export interface LogEvent {
  readonly id: string;
  readonly at: string;
  readonly kind: LogKind;
  readonly squad: string;
  readonly squadName?: string;
  readonly by: Person & { readonly short: string; readonly learner: boolean };
  /** The chat's state before and after, where the event changed it. */
  readonly from: ChatState | null;
  readonly to: ChatState | null;
  readonly reason: string;
  /** The moderation case the event belongs to; '' where it has none. */
  readonly case: string;
}

export const LOG_SPANS = [
  { key: '7', label: 'Last 7 days' },
  { key: '30', label: 'Last 30 days' },
  { key: 'all', label: 'This term' },
] as const;
export type LogSpan = (typeof LOG_SPANS)[number]['key'];

export interface LogQuery {
  readonly words: string;
  /** A squad's id, or 'all'. */
  readonly squad: string;
  readonly group: 'all' | LogGroup;
  readonly span: LogSpan;
  readonly newestFirst: boolean;
}

export const LOG_PAGE = 7;
const DAY_MS = 86_400_000;
/** The day of an event as the school lives it: the app's times are East Africa's. */
const dayOf = (at: string): string => new Date(new Date(at).getTime() + 3 * 3_600_000).toISOString().slice(0, 10);

export function findEvents(log: readonly LogEvent[], squads: readonly Squad[], q: LogQuery, today: string): readonly LogEvent[] {
  const from = q.span === 'all' ? '' : new Date(new Date(`${today}T00:00:00Z`).getTime() - (Number(q.span) - 1) * DAY_MS).toISOString().slice(0, 10);
  const found = log.filter((e) => (q.squad === 'all' || e.squad === q.squad) && (q.group === 'all' || LOG_GROUP[e.kind] === q.group) && dayOf(e.at) >= from && has(q.words, LOG_LABEL[e.kind], squadNameOf(squads, e), e.by.name));
  return [...found].sort((x, y) => (q.newestFirst ? y.at.localeCompare(x.at) : x.at.localeCompare(y.at)));
}

/** "Today, 24 Dec", "Yesterday, 23 Dec", then "22 Dec". */
export function dayLabel(day: string, today: string): string {
  const [, m, d] = day.split('-').map(Number);
  const date = `${d} ${MONTH_SHORT[m - 1]}`;
  const ago = Math.round((new Date(`${today}T00:00:00Z`).getTime() - new Date(`${day}T00:00:00Z`).getTime()) / DAY_MS);
  return ago === 0 ? `Today, ${date}` : ago === 1 ? `Yesterday, ${date}` : date;
}

/** One page of the log, its events under the day they happened. */
export function byDay(events: readonly LogEvent[], today: string): readonly { readonly day: string; readonly label: string; readonly events: readonly LogEvent[] }[] {
  const days = [...new Set(events.map((e) => dayOf(e.at)))];
  return days.map((day) => ({ day, label: dayLabel(day, today), events: events.filter((e) => dayOf(e.at) === day) }));
}

export const eventTime = (e: LogEvent): string => designClock(e.at);

/** "24 Dec 2026 · 10:18 AM EAT". */
export function eventWhen(e: LogEvent): string {
  const [y, m, d] = dayOf(e.at).split('-').map(Number);
  return `${d} ${MONTH_SHORT[m - 1]} ${y} · ${eventTime(e)} EAT`;
}

/** Up to three page numbers around the open one, as the design's pager shows them. */
export function pagerOf(page: number, pages: number, shown = 3): readonly number[] {
  const first = Math.max(1, Math.min(page - 1, pages - shown + 1));
  return Array.from({ length: Math.min(shown, pages) }, (_, i) => first + i);
}

/**
 * The log as a file: what happened, when, in which squad and who did it, learners by name (Edwin, 25 Dec 2026). Neither a
 * reason nor what was said leaves the page: private notes stay with the moderators.
 */
export function logRows(events: readonly LogEvent[], squads: readonly Squad[]): readonly (readonly string[])[] {
  return [['When', 'Activity', 'Squad', 'By'], ...events.map((e) => [eventWhen(e), LOG_LABEL[e.kind], squadNameOf(squads, e), e.by.name])];
}

/** The name of the squad a case or an event belongs to. */
export const squadNameOf = (squads: readonly Squad[], of: { readonly squad: string; readonly squadName?: string }): string => squadOf(squads, of.squad)?.name ?? of.squadName ?? '';

export const squadOf = (squads: readonly Squad[], id: string): Squad | undefined => squads.find((s) => s.id === id);

export interface SquadsView {
  readonly roster: Roster;
  /** The day the page is drawn on, YYYY-MM-DD. */
  readonly today: string;
  /** The moment the sample is drawn at; null for the real clock. */
  readonly now: Date | null;
  readonly classes: readonly string[];
  readonly className: string;
  readonly subjects: readonly string[];
  readonly subject: string;
  readonly squads: readonly Squad[];
  /** The class's live classes whose learners are ready in squads, newest first. */
  readonly offers: readonly ClassOffer[];
  /** The next discussion; `call` is whether there is a call to start, which one in the squad's chat has not. */
  readonly upcoming: { readonly title: string; readonly squad: string; readonly when: string; readonly call: boolean } | null;
  /** Sessions still to be held, or held and waiting for a summary. */
  readonly sessions: readonly PlannedSession[];
  readonly cases: readonly ModerationCase[];
  readonly tasks: readonly GroupTask[];
  readonly live: LiveSession | null;
  readonly log: readonly LogEvent[];
  /** The squad whose workspace is open; null while none is. */
  readonly room: SquadRoom | null;
}

/** What the teacher can do. Each settles when it is stored, and rejects with why where it is refused. */
export interface SquadsActions {
  readonly create: (squad: NewSquad) => Promise<void>;
  /** Groups to look at; nothing is stored. */
  readonly suggest: (method: GroupMethod, topic: string, size: number) => Promise<readonly ProposedGroup[]>;
  /** `size` is the most learners each squad may hold. */
  readonly makeGroups: (groups: readonly ProposedGroup[], size: number) => Promise<void>;
  /** Opens the squads of a live class. `topic` is '' where its lesson has one. */
  readonly openFromClass: (session: string, topic: string, groups: readonly (readonly string[])[]) => Promise<void>;
  readonly pickClass: (name: string) => void;
  readonly pickSubject: (name: string) => void;
  /** Make the signed-in teacher the squad's moderator. */
  readonly moderate: (squad: string) => Promise<void>;
  readonly setChat: (squad: string, chat: ChatState, reason: string) => Promise<void>;
  readonly decide: (id: string, decision: Decision, note: string) => Promise<void>;
  /** `learner` is their id, or their name where the page has no id for them. */
  readonly remind: (task: string, learner: string) => Promise<void>;
  /** `anyway` plans it although some of the squad have something else then. */
  readonly planSession: (session: NewSession, anyway: boolean) => Promise<void>;
  readonly moveSession: (session: PlannedSession, to: SessionTimes, anyway: boolean) => Promise<void>;
  readonly cancelSession: (session: PlannedSession) => Promise<void>;
  readonly closeSession: (session: PlannedSession, words: SessionSummary) => Promise<void>;
  readonly startSession: () => Promise<void>;
  readonly endSession: () => Promise<void>;
  readonly acknowledge: (name: string) => Promise<void>;
  readonly say: (text: string) => Promise<void>;
  /** Share a file with the squad in the session; null where files can't be sent. */
  readonly attach: (() => Promise<void>) | null;
  /** Open one squad's workspace, or none. */
  readonly openRoom: (squad: string | null) => Promise<void>;
  readonly room: RoomActions;
  readonly exportLog: (events: readonly LogEvent[]) => Promise<void>;
}
