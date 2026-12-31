/**
 * A Study Squad's session as the teacher plans, moves and closes it: its times in school time, what a form still needs,
 * and the rows of "Planned sessions". Pure: no colours, no fetching.
 */
import type { components } from '@/lib/api/schema';
import { designClock, MONTH_SHORT, schoolDay } from '@/lib/format/dates';

import type { RosterTopic } from './squad-forms';
import type { ChatState } from './squads-page';

/** A day and a time of day, in school time: 2026-12-31 at 16:00. */
export interface Moment {
  readonly day: string;
  readonly time: string;
}

export interface SessionTimes {
  readonly start: Moment;
  readonly minutes: number;
  /** Until when the question can be answered in writing. */
  readonly closes: Moment;
}

export interface NewSession extends SessionTimes {
  readonly squad: string;
  readonly skill: string;
  readonly question: string;
  readonly call: boolean;
  /** The Microsoft Teams meeting of a call, and the teacher's word that its lobby holds people. */
  readonly link: string;
  readonly lobby: boolean;
  /** The learner who leads, by id; '' for whoever has led least. */
  readonly leader: string;
}

export interface PlannedSession extends SessionTimes {
  readonly id: string;
  readonly squad: string;
  readonly title: string;
  readonly question: string;
  readonly call: boolean;
  /** Learners who wrote an answer, and the others, who may still have come to a call. */
  readonly answered: readonly string[];
  readonly notYet: readonly string[];
}

/** What the teacher read of a session once it was held. */
export interface SessionSummary {
  readonly summary: string;
  readonly unresolved: string;
  readonly next: string;
}

export type ApiSession = components['schemas']['ClassSquadSession'];

export const QUESTION_MAX = 500;
export const NEXT_MAX = 300;
export const LINK_MAX = 500;
const TITLE_MAX = 120;
const ANSWER_DAYS_MAX = 14;
export const USUAL_MINUTES = 40;
export const SESSION_MINUTES = [20, 30, 40, 60, 90, 120] as const;
/** When a session usually starts, and when its answers close the day after. */
const USUAL_START = '16:00';
const USUAL_CLOSE = '18:00';

const FIRST_HOUR = 6;
const LAST_HOUR = 21;

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

/** A moment as the server takes it. Kampala keeps UTC+3 all year. */
export const momentIso = (m: Moment): string => new Date(`${m.day}T${m.time}:00+03:00`).toISOString();
const at = (m: Moment): number => Date.parse(momentIso(m));

export function momentOf(iso: string | Date): Moment {
  const when = new Date(iso);
  const clock = new Date(when.getTime() + 3 * 60 * MINUTE_MS).toISOString();
  return { day: schoolDay(when), time: clock.slice(11, 16) };
}

const dayAfter = (day: string): string => new Date(Date.parse(`${day}T00:00:00Z`) + DAY_MS).toISOString().slice(0, 10);

export function dayLabel(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return `${WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}, ${d} ${MONTH_SHORT[m - 1]}`;
}

/** "Thu, 31 Dec · 4:00 PM"; with `now`, today's is "Today · 4:00 PM". */
export function momentLabel(m: Moment, now?: Date): string {
  return `${now && schoolDay(now) === m.day ? 'Today' : dayLabel(m.day)} · ${designClock(momentIso(m))}`;
}

/** The half hours of a school day, and the time already chosen where it is none of them. */
export function timesOf(now: string): readonly { readonly key: string; readonly label: string }[] {
  const all = Array.from({ length: (LAST_HOUR - FIRST_HOUR) * 2 + 1 }, (_, i) => `${String(FIRST_HOUR + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 === 0 ? '00' : '30'}`);
  return [...new Set([...all, now])].toSorted().map((time) => ({ key: time, label: designClock(momentIso({ day: '2026-01-01', time })) }));
}

/** 4:00 PM today while the squad still has an hour's notice, otherwise tomorrow. */
export function firstMoment(now: Date): Moment {
  const today = { day: schoolDay(now), time: USUAL_START };
  return at(today) - now.getTime() >= 60 * MINUTE_MS ? today : { day: dayAfter(today.day), time: USUAL_START };
}

export const closesUsually = (start: Moment): Moment => ({ day: dayAfter(start.day), time: USUAL_CLOSE });

export function timesProblem({ start, minutes, closes }: SessionTimes, now: Date): string {
  const ends = at(start) + minutes * MINUTE_MS;
  if (at(start) <= now.getTime()) return 'Choose a time that is still to come.';
  if (at(closes) < ends) return 'Answers can’t close before the session ends.';
  if (at(closes) > ends + ANSWER_DAYS_MAX * DAY_MS) return `Answers close at most ${ANSWER_DAYS_MAX} days after the session.`;
  return '';
}

/** What a new session still needs before it can be planned; '' when nothing. */
export function newSessionProblem(s: NewSession, chat: ChatState | undefined, now: Date): string {
  if (!s.squad || chat === undefined) return 'Choose a squad.';
  if (chat !== 'open') return 'Open this squad’s chat first: the question is answered there.';
  if (!s.question.trim()) return 'Write the question the squad will answer.';
  const times = timesProblem(s, now);
  if (times) return times;
  if (s.call && !s.link.trim()) return 'Paste the link of your Microsoft Teams meeting.';
  if (s.call && !s.lobby) return 'Say that people wait in the Teams lobby until you let them in.';
  return '';
}

/** The session's title: its skill, cut at a word where that is a long outcome. */
export function shortTitle(skill: string): string {
  const words = skill.trim().replace(/\s+/g, ' ').replace(/\.$/, '');
  if (words.length <= TITLE_MAX) return words;
  const cut = words.slice(0, TITLE_MAX - 1);
  return `${cut.slice(0, cut.lastIndexOf(' ')).replace(/[^\p{L}\p{N}]+$/u, '')}…`;
}

/** What a session can work on: the squad's topic, or one of that topic's outcomes. */
export function skillsOf(topic: string, topics: readonly RosterTopic[]): readonly string[] {
  if (!topic) return [];
  const found = topics.find((t) => t.name === topic) ?? topics.find((t) => t.name.startsWith(`${topic} (`));
  return [...new Set([topic, ...(found?.outcomes ?? [])])];
}

interface SquadOf {
  readonly id: string;
  readonly members: readonly { readonly id?: string; readonly name: string }[];
}

/** The sessions of these squads that are still planned, each with the names of those who answered. */
export function sessionsOf(list: readonly ApiSession[], squads: readonly SquadOf[]): readonly PlannedSession[] {
  return list.flatMap((e) => {
    const squad = squads.find((q) => q.id === String(e.squad_id));
    if (!squad || e.status !== 'planned') return [];
    const named = (ids: readonly number[]) => ids.flatMap((id) => squad.members.filter((m) => m.id === String(id)).map((m) => m.name));
    return [
      {
        id: String(e.id),
        squad: squad.id,
        title: e.title,
        question: e.question,
        start: momentOf(e.starts_at),
        minutes: Math.round((Date.parse(e.ends_at) - Date.parse(e.starts_at)) / MINUTE_MS),
        closes: momentOf(e.respond_by),
        call: e.way === 'call',
        answered: named(e.heard_from),
        notYet: named(e.not_yet),
      },
    ];
  });
}

export interface SessionRow {
  readonly session: PlannedSession;
  readonly when: string;
  readonly how: string;
  /** It has started, so it is closed with a summary rather than moved. */
  readonly begun: boolean;
}

/** What is coming, soonest first, then what has been held and waits for its summary. */
export function sessionRows(sessions: readonly PlannedSession[], now: Date): readonly SessionRow[] {
  return sessions
    .map((session) => ({ session, when: momentLabel(session.start, now), how: session.call ? 'Video call' : 'In chat', begun: at(session.start) <= now.getTime() }))
    .toSorted((a, b) => Number(a.begun) - Number(b.begun) || at(a.session.start) - at(b.session.start));
}
