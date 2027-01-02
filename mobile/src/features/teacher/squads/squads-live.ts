/**
 * The Study Squads page on real data: the Go API's answers (/api/v1/class-squads/…) in the shape the design draws, and
 * what the page's forms send back. Nothing here is sample data. A learner goes by the short name the squads use, and by
 * their whole name where two in one list would read the same.
 */
import { countOf } from '@/lib/plural';
import type { Picture } from '@/components/picture';
import type { components } from '@/lib/api/schema';
import { designClock, designWhen, schoolDay } from '@/lib/format/dates';
import { timeAgo } from '@/lib/inbox/inbox';

import type { ClassOffer } from './from-class';
import type { GroupMethod, NewSquad, ProposedGroup, Roster } from './squad-forms';
import type { ProgressRow, Resource, RoomMessage, RoomSettings, SquadRoom } from './squad-room';
import { type ApiSession, momentIso, type NewSession, sessionsOf, type SessionTimes, shortTitle } from './squad-sessions';
import type { GroupTask, LogEvent, ModerationCase, Squad, SquadMark, SquadsView } from './squads-page';

type Schemas = components['schemas'];
export type ApiSquad = Schemas['ClassSquad'];
export type ApiDetail = Schemas['ClassSquadDetail'];
export type ApiJoinRequest = Schemas['ClassSquadRequest'];
export type ApiInvitation = Schemas['ClassSquadInvitation'];
export type ApiRoster = Schemas['ClassSquadRoster'];
export type ApiCase = Schemas['ClassSquadCase'];
export type ApiTask = Schemas['ClassSquadTask'];
export type ApiOffer = Schemas['ClassSquadOffer'];
export type ApiEvent = Schemas['ClassSquadEvent'];
export type ApiStudy = Schemas['ClassSquadStudy'];
export type ApiProgress = Schemas['ClassSquadProgress'];
type SettingsBody = Schemas['ClassSquadSettings'];
type NewSquadBody = SettingsBody & { class_id: number; topic_id: number; outcome_ids: number[]; learner_ids: number[] };

/** A class and the one subject its teacher teaches it: what the page's two choices at the top pick. */
export interface Choice {
  readonly id: number;
  readonly name: string;
  readonly subject: string;
  readonly own: boolean;
  readonly teacher: string;
}

const picture = (base: string, path: string): Picture | null => (path ? { uri: `${base}${path}` } : null);

/** "Daniel Okello" → "Daniel O.". */
function shortName(name: string): string {
  const [first = '', ...rest] = name.trim().split(/\s+/);
  const last = rest.at(-1);
  return last ? `${first} ${last[0]}.` : first;
}

interface Named {
  readonly learner_id: number | null;
  readonly name: string;
}

/** What each learner of one list is called in it. */
function namesOf(people: readonly Named[]): (p: Named) => string {
  const full = new Map(people.filter((p) => p.learner_id !== null).map((p) => [p.learner_id, p.name]));
  const used = [...full.values()].map(shortName);
  return (p) => {
    const short = shortName(p.name);
    return used.filter((n) => n === short).length > 1 ? p.name : short;
  };
}

/** Which picture goes with what is studied, by the words of its topic; a book for anything else. */
const MARK_WORDS: readonly (readonly [SquadMark, RegExp])[] = [
  ['algebra', /equation|algebra|expression|formula|inequalit/i],
  ['geometry', /angle|geometr|shape|triangle|circle|construction|bearing/i],
  ['fraction', /fraction|decimal|ratio|proportion/i],
  ['chart', /statistic|data|graph|chart|probabilit/i],
  ['calculator', /arithmetic|business|profit|loss|percent|interest|number|money|cost/i],
];
const TASK_WORDS: readonly (readonly [SquadMark, RegExp])[] = [['survey', /survey|questionnaire/i], ['layout', /layout|garden|map/i], ...MARK_WORDS];
export const markOf = (topic: string): SquadMark => MARK_WORDS.find(([, words]) => words.test(topic))?.[0] ?? 'book';

function setupOf(s: ApiSquad['setup']): Squad['setup'] {
  return { classActive: s.class_active, learnersVerified: s.learners_verified, moderator: s.moderator, rulesSet: s.rules_set, reporting: s.reporting, serverModeration: s.server_moderation, permissions: s.permissions };
}

export function squadsOf(squads: readonly ApiSquad[], base: string): readonly Squad[] {
  return squads.map((q) => {
    const called = namesOf(q.people);
    return { id: String(q.id), name: q.name, topic: q.topic || q.subject, mark: markOf(q.topic), members: q.people.map((p) => ({ id: String(p.learner_id), name: called(p), face: picture(base, p.photo) })), chat: q.chat, setup: setupOf(q.setup) };
  });
}

/** What a case is about, in a few words: what the learners who reported it wrote, or what Maple held. */
function aboutOf(c: ApiCase): string {
  if (c.kind === 'link') return 'External link';
  if (c.kind === 'file') return countOf(c.thread.find((m) => m.flagged)?.files.length ?? 1, 'page of working', 'pages of working');
  if (c.kind === 'staff') return 'Escalated by staff';
  return [...new Set(c.reasons)].join(' · ');
}

/** A case somebody decided, or one escalated to the safeguarding lead that the reader can no longer decide. */
function decidedOf(c: ApiCase): ModerationCase['decided'] {
  if (c.decided) return { decision: c.decided.decision, note: c.decided.note, by: c.decided.by };
  if (c.escalated && !c.may_decide) return { decision: 'escalate', note: c.escalated.note, by: c.escalated.by };
  return null;
}

export function casesOf(cases: readonly ApiCase[], base: string, now: Date): readonly ModerationCase[] {
  return cases.map((c) => {
    const called = namesOf(c.thread.filter((m) => !m.staff));
    return {
      id: String(c.id),
      kind: c.kind === 'staff' ? 'report' : c.kind,
      squad: String(c.squad_id),
      squadName: c.squad,
      about: aboutOf(c),
      ago: timeAgo(c.opened_at, now),
      thread: c.thread.map((m) => ({ id: m.id, by: { name: m.staff ? m.name : called(m), face: picture(base, m.photo) }, time: designClock(m.sent_at), text: m.text, pages: m.files, reported: m.flagged })),
      decided: decidedOf(c),
    };
  });
}

export const taskId = (squad: number, activity: number): string => `${squad}:${activity}`;

/** What the squad handed in is one report, written in Maple. */
const REPORT = 'Final report';
/** How much of a learner's own words the table shows; the panel has them all. */
const EVIDENCE_SHOWN = 60;
function evidenceOf(words: string): string {
  const line = words.trim().split('\n')[0];
  return line.length > EVIDENCE_SHOWN ? `${line.slice(0, EVIDENCE_SHOWN).trimEnd()}…` : line;
}

export function tasksOf(tasks: readonly ApiTask[], base: string): readonly GroupTask[] {
  return tasks.map((t) => {
    const called = namesOf(t.parts);
    return {
      id: taskId(t.squad_id, t.activity_id),
      title: t.title,
      squad: String(t.squad_id),
      mark: TASK_WORDS.find(([, words]) => words.test(t.title))?.[0] ?? 'book',
      status: t.status,
      due: t.due_at ? schoolDay(t.due_at) : '',
      brief: t.brief,
      file: t.report ? REPORT : '',
      report: t.report,
      parts: t.parts.map((p) => ({ learner: String(p.learner_id), by: { name: called(p), face: picture(base, p.photo) }, role: p.role, evidence: evidenceOf(p.contribution), words: p.contribution, reminded: p.reminded })),
    };
  });
}

const chatOf = (chat: string) => (chat === 'open' || chat === 'paused' || chat === 'closed' ? chat : null);

export function logOf(events: readonly ApiEvent[], base: string): readonly LogEvent[] {
  return events.map((e) => ({
    id: String(e.id),
    at: e.at,
    kind: e.kind,
    squad: String(e.squad_id),
    squadName: e.squad,
    by: { name: e.by, short: e.by_learner ? shortName(e.by) : e.by.replace(/^(Mr|Mrs|Ms|Miss|Dr)\.? /, ''), face: picture(base, e.photo), learner: e.by_learner },
    from: chatOf(e.from_chat),
    to: chatOf(e.to_chat),
    reason: e.reason,
    case: e.case_id == null ? '' : String(e.case_id),
  }));
}

/** The class's topics as the forms list them: one that shares its name with another says its term. */
function topicNames(roster: ApiRoster): readonly { readonly id: number; readonly name: string; readonly outcomes: ApiRoster['topics'][number]['outcomes'] }[] {
  const twice = (name: string) => roster.topics.filter((t) => t.name === name).length > 1;
  return roster.topics.map((t) => ({ id: t.id, name: twice(t.name) ? `${t.name} (${t.term ? `Term ${t.term}` : t.id})` : t.name, outcomes: t.outcomes }));
}

export function rosterOf(roster: ApiRoster | null, choice: Choice | null, base: string): Roster {
  return {
    teacher: choice?.teacher ?? '',
    learners: roster?.learners.map((l) => ({ id: String(l.learner_id), name: l.name, face: picture(base, l.photo) })) ?? [],
    topics: roster ? topicNames(roster).map((t) => ({ name: t.name, outcomes: t.outcomes.map((o) => o.text) })) : [],
    coModerators: roster?.co_moderators.map((m) => m.name) ?? [],
    rules: roster?.rules ?? '',
  };
}

function topicId(roster: ApiRoster, name: string): number {
  const topic = topicNames(roster).find((t) => t.name === name);
  if (!topic) throw new Error('That topic is no longer one of the class’s. Reload the page.');
  return topic.id;
}

export function newSquadBody(squad: NewSquad, roster: ApiRoster): NewSquadBody {
  const topic = topicId(roster, squad.topic);
  const outcomes = topicNames(roster).find((t) => t.id === topic)?.outcomes ?? [];
  return {
    class_id: roster.class_id,
    topic_id: topic,
    outcome_ids: outcomes.filter((o) => squad.outcomes.includes(o.text)).map((o) => o.id),
    learner_ids: squad.learners.map(Number),
    name: squad.name.trim(),
    description: squad.description.trim(),
    objective: squad.objective.trim(),
    max_members: squad.max ?? 0,
    starts_on: squad.start,
    ends_on: squad.end,
    co_moderator_id: roster.co_moderators.find((m) => m.name === squad.coModerator)?.id ?? null,
    rules: squad.rules.trim(),
    // Learners may send photographs of their working unless the teacher switches it off in the squad's settings.
    allow_files: true,
    allow_video: squad.video,
    allow_group_work: squad.groupWork,
  };
}

/** A squad's settings as they are saved. A co-moderator who left the list since stays who they were. */
export function settingsBody(s: RoomSettings, roster: ApiRoster | null, now: ApiDetail['settings']): SettingsBody {
  const kept = s.coModerator !== '' && s.coModerator === now.co_moderator ? (now.co_moderator_id ?? null) : null;
  return {
    name: s.name.trim(),
    description: s.description.trim(),
    objective: s.objective.trim(),
    max_members: s.max ?? 0,
    starts_on: s.start,
    ends_on: s.end,
    co_moderator_id: kept ?? roster?.co_moderators.find((m) => m.name === s.coModerator)?.id ?? null,
    rules: s.rules.trim(),
    allow_files: s.attachments,
    allow_video: s.video,
    allow_group_work: s.groupWork,
  };
}

/** The ways the server shares a class out; choosing the members by hand is the form's own. */
export type SharedOut = Exclude<GroupMethod, 'manual'>;

export function suggestBody(method: SharedOut, topic: string, size: number, roster: ApiRoster) {
  return { class_id: roster.class_id, method, topic_id: topicId(roster, topic), max_members: size };
}

export function groupsBody(groups: readonly ProposedGroup[], size: number, roster: ApiRoster) {
  return { class_id: roster.class_id, max_members: size, groups: groups.map((g) => ({ name: g.name.trim(), topic_id: topicId(roster, g.topic), learner_ids: g.learners.map(Number) })) };
}

type ApiMessage = ApiDetail['messages'][number];

function messageOf(m: ApiMessage, called: (p: Named) => string, base: string): RoomMessage {
  return {
    id: m.id,
    learner: m.staff || m.learner_id == null ? undefined : String(m.learner_id),
    by: { name: m.staff ? m.name : called({ learner_id: m.learner_id ?? null, name: m.name }), face: picture(base, m.photo) },
    teacher: m.staff,
    day: schoolDay(m.sent_at),
    time: designClock(m.sent_at),
    text: m.text,
    file: '',
    pages: m.files,
    state: m.state,
    pinned: m.pinned,
    verified: m.verified,
    correction: m.correction,
  };
}

const resourcesOf = (list: ApiStudy['library']): readonly Resource[] => list.map((r) => ({ id: r.ref, kind: r.kind, title: r.title, detail: r.detail }));

/** One squad's workspace. The discussion is the squad's own room: an activity's discussion is read in the activity. */
export function roomOf(detail: ApiDetail, study: ApiStudy, progress: readonly ApiProgress[], invited: readonly ApiInvitation[], asking: readonly ApiJoinRequest[], base: string): SquadRoom {
  const standing = detail.members.filter((m) => m.in_class && !m.removed);
  const called = namesOf(detail.members);
  const s = detail.settings;
  return {
    squad: String(detail.id),
    invited: invited.map((i) => ({ learner: String(i.learner_id), status: i.status, by: i.respond_by })),
    asking: asking.map((a) => ({ id: a.id, learner: String(a.learner_id), name: called(a), face: picture(base, a.photo), asked: designWhen(a.asked_at).replace('Today', 'today') })),
    settings: {
      name: s.name,
      description: s.description ?? '',
      objective: s.objective,
      max: s.max_members,
      start: s.starts_on,
      end: s.ends_on ?? '',
      coModerator: s.co_moderator,
      rules: s.rules,
      attachments: s.allow_files ?? false,
      video: s.allow_video ?? false,
      groupWork: s.allow_group_work ?? false,
    },
    outcomes: detail.outcomes,
    members: standing.map((m) => ({ id: String(m.learner_id), name: called(m), face: picture(base, m.photo), role: m.role, mutedUntil: m.muted_until })),
    messages: detail.messages.filter((m) => m.activity_id == null).map((m) => messageOf(m, called, base)),
    resources: resourcesOf(study.resources),
    library: resourcesOf(study.library),
    progress: progress.map((p): ProgressRow => ({ id: String(p.learner_id), name: called(p), face: picture(base, p.photo), before: p.before ?? null, after: p.after ?? null, took: { messages: p.messages, partsDone: p.parts_done, partsGiven: p.parts_given } })),
  };
}

const unique = (names: readonly string[]): readonly string[] => [...new Set(names)];

/** The class and subject the names at the top pick: the subject stays where the class has it, else its first. */
export function choiceFor(choices: readonly Choice[], name: string, subject: string): Choice | null {
  const ofClass = choices.filter((c) => c.name === name);
  return ofClass.find((c) => c.subject === subject) ?? ofClass[0] ?? null;
}

const offersOf = (offers: readonly ApiOffer[], now: Date): readonly ClassOffer[] =>
  offers.map((o) => ({
    session: String(o.session_id),
    title: o.title,
    when: designWhen(o.started_at, now),
    hasTopic: o.topic_id !== null,
    questions: o.questions,
    groups: o.groups.map((g) => g.map((l) => ({ id: String(l.id), name: l.name }))),
  }));

/** The squads of a live class as the teacher shared them out, with the topic they chose where its lesson has none. */
export const fromClassBody = (topic: string, groups: readonly (readonly string[])[], roster: ApiRoster) => ({ ...(topic ? { topic_id: topicId(roster, topic) } : {}), groups: groups.map((g) => g.map(Number)) });

interface LiveParts {
  readonly choices: readonly Choice[];
  readonly choice: Choice | null;
  readonly squads: readonly ApiSquad[];
  readonly cases: readonly ApiCase[];
  readonly tasks: readonly ApiTask[];
  readonly events: readonly ApiEvent[];
  readonly sessions: readonly ApiSession[];
  readonly offers: readonly ApiOffer[];
  readonly roster: ApiRoster | null;
  readonly room: SquadRoom | null;
  readonly base: string;
  readonly now: Date;
}

/** When a session is held, as the server takes it. */
export const timesBody = (t: SessionTimes, anyway: boolean) => ({ starts_at: momentIso(t.start), minutes: t.minutes, respond_by: momentIso(t.closes), anyway });

export function sessionBody(s: NewSession, anyway: boolean) {
  const call = s.call ? { meeting_link: s.link.trim(), lobby_checked: s.lobby } : {};
  return { ...timesBody(s, anyway), ...call, title: shortTitle(s.skill), question: s.question.trim(), facilitator_id: s.leader ? Number(s.leader) : null };
}

/** The squad whose study session comes first, or is running now. */
export function nextOf(squads: readonly ApiSquad[]): { readonly squad: number; readonly next: NonNullable<ApiSquad['next_session']> } | null {
  const planned = squads.flatMap((q) => (q.next_session ? [{ squad: q.id, next: q.next_session }] : []));
  return [...planned].sort((a, b) => a.next.starts_at.localeCompare(b.next.starts_at))[0] ?? null;
}

const upcomingOf = (squads: readonly ApiSquad[], now: Date): SquadsView['upcoming'] => {
  const first = nextOf(squads);
  return first && { title: first.next.title, squad: String(first.squad), when: `${designWhen(first.next.starts_at, now)} EAT`, call: first.next.way === 'call' };
};

/** The page for one class and subject. The call itself runs in Microsoft Teams, so no session is drawn as live here. */
export function squadsViewOf(p: LiveParts): SquadsView {
  const at = p.choice?.id;
  const squads = p.squads.filter((q) => q.class_id === at);
  const drawn = squadsOf(squads, p.base);
  return {
    roster: rosterOf(p.roster, p.choice, p.base),
    today: schoolDay(p.now),
    now: null,
    classes: unique(p.choices.map((c) => c.name)),
    className: p.choice?.name ?? '',
    subjects: unique(p.choices.filter((c) => c.name === p.choice?.name).map((c) => c.subject)),
    subject: p.choice?.subject ?? '',
    squads: drawn,
    sessions: sessionsOf(p.sessions, drawn),
    offers: offersOf(p.offers.filter((o) => o.class_id === at), p.now),
    upcoming: upcomingOf(squads, p.now),
    cases: casesOf(p.cases.filter((c) => c.class_id === at), p.base, p.now),
    tasks: tasksOf(p.tasks.filter((t) => squads.some((q) => q.id === t.squad_id)), p.base),
    live: null,
    log: logOf(p.events.filter((e) => e.class_id === at), p.base),
    room: p.room,
  };
}
