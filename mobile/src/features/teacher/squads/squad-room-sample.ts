/** One squad's workspace in the sample, for the design build: each squad's room, and what the teacher's actions change in it. */
import type { mock } from '@/mock';

import { type NewSquad, type RosterLearner, USUAL_SIZE } from './squad-forms';
import { daysOn, type Resource, type RoomMember, type RoomMessage, type SquadRoom, type TookPart } from './squad-room';
import type { Squad } from './squads-page';

type Sample = typeof mock.teacher.studySquads;
type RoomSample = Sample['rooms'][string];
type Key = Sample['members'][number]['key'];

function sampleMessage(sample: Sample, m: RoomSample['said'][number]): RoomMessage {
  const who = sample.members.find((p) => p.key === m.by);
  return {
    id: m.id,
    by: who ? { name: who.name, face: who.face } : { name: sample.teacher.name, face: sample.teacher.face },
    teacher: !who,
    day: m.day ?? sample.today,
    time: m.time,
    text: m.text,
    file: m.file ?? '',
    state: m.held ? 'held' : 'shown',
    pinned: m.pinned ?? false,
    verified: m.verified ?? false,
    correction: m.correction ?? '',
  };
}

function drawnRoom(sample: Sample, squad: Sample['squads'][number], r: RoomSample): SquadRoom {
  const people = squad.members.map((m) => sample.members.find((p) => p.name === m.name)).filter((p) => p !== undefined);
  const check = (key: Key, at: 0 | 1) => {
    const [before, after, helped] = r.marks[key] ?? [null, null];
    const marks = at === 0 ? before : after;
    return marks === null ? null : ({ task: at === 0 ? r.checks.before : r.checks.after, marks, max: r.checks.max, support: at === 1 && helped ? 'helped' : 'alone' } as const);
  };
  const parts = sample.tasks.filter((t) => t.squad === squad.id).flatMap((t) => [...t.parts]);
  const tookPart = (p: Sample['members'][number]): TookPart => {
    const own = parts.filter((x) => x.by.name === p.name);
    return { messages: r.said.filter((m) => m.by === p.key && !m.held).length, partsDone: own.filter((x) => x.evidence !== '').length, partsGiven: own.length };
  };
  const asks = (r.asking ?? []).flatMap((x, i) => {
    const who = sample.members.find((p) => p.key === x.by);
    return who ? [{ id: i + 1, learner: who.id, name: who.name, face: who.face, asked: `today, ${x.time}` }] : [];
  });
  return {
    squad: squad.id,
    invited: [],
    asking: asks,
    settings: { name: squad.name, description: r.description, objective: r.objective, max: USUAL_SIZE, start: r.start, end: r.end, coModerator: r.coModerator, rules: sample.roster.rules, attachments: true, video: true, groupWork: true },
    outcomes: r.outcomes,
    members: people.map((p) => ({ id: p.id, name: p.name, face: p.face, role: r.roles[p.key] ?? '', mutedUntil: '' })),
    messages: r.said.map((m) => sampleMessage(sample, m)),
    resources: sample.library.filter((x) => r.resources.includes(x.id)),
    library: sample.library,
    progress: people.map((p) => ({ id: p.id, name: p.name, face: p.face, before: check(p.key, 0), after: check(p.key, 1), took: tookPart(p) })),
  };
}

const NO_PART: TookPart = { messages: 0, partsDone: 0, partsGiven: 0 };

export type Rooms = Readonly<Record<string, SquadRoom>>;

export const sampleRooms = (sample: Sample): Rooms => Object.fromEntries(sample.squads.map((q) => [q.id, drawnRoom(sample, q, sample.rooms[q.id])]));

const joined = (l: RosterLearner): RoomMember => ({ id: l.id, name: l.name, face: l.face, role: '', mutedUntil: '' });

/** The room once a request to join is answered. */
export const withoutAsk = (r: SquadRoom, id: number): SquadRoom => ({ ...r, asking: r.asking.filter((a) => a.id !== id) });

/** The room of a squad made on the page: nothing said, given or assessed yet. */
export function newRoom(sample: Sample, squad: Squad, learners: readonly RosterLearner[], made?: NewSquad): SquadRoom {
  return {
    squad: squad.id,
    invited: [],
    asking: [],
    settings: {
      name: squad.name,
      description: made?.description ?? '',
      objective: made?.objective ?? '',
      max: made?.max ?? Math.max(USUAL_SIZE, learners.length),
      start: made?.start ?? sample.today,
      end: made?.end ?? '',
      coModerator: made?.coModerator ?? '',
      rules: made?.rules ?? sample.roster.rules,
      attachments: true,
      video: made?.video ?? false,
      groupWork: made?.groupWork ?? true,
    },
    outcomes: made?.outcomes ?? sample.roster.topics.find((t) => t.name === squad.topic)?.outcomes ?? [],
    members: learners.map(joined),
    messages: [],
    resources: [],
    library: sample.library,
    progress: learners.map((l) => ({ id: l.id, name: l.name, face: l.face, before: null, after: null, took: NO_PART })),
  };
}

export const withMessage = (r: SquadRoom, id: number, to: Partial<RoomMessage>): SquadRoom => ({ ...r, messages: r.messages.map((m) => (m.id === id ? { ...m, ...to } : m)) });

export const withMember = (r: SquadRoom, id: string, to: Partial<RoomMember>): SquadRoom => ({ ...r, members: r.members.map((m) => (m.id === id ? { ...m, ...to } : m)) });

export function withJoined(r: SquadRoom, learners: readonly RosterLearner[]): SquadRoom {
  const fresh = learners.filter((l) => !r.members.some((m) => m.id === l.id));
  return { ...r, members: [...r.members, ...fresh.map(joined)], progress: [...r.progress, ...fresh.map((l) => ({ id: l.id, name: l.name, face: l.face, before: null, after: null, took: NO_PART }))] };
}

/** A learner who left: their messages stay in the discussion, their place and their progress row do not. */
export const without = (r: SquadRoom, id: string): SquadRoom => ({ ...r, members: r.members.filter((m) => m.id !== id), progress: r.progress.filter((p) => p.id !== id) });

export const withResource = (r: SquadRoom, given: Resource): SquadRoom => (r.resources.some((x) => x.id === given.id) ? r : { ...r, resources: [...r.resources, given] });

/** The day so many days on, YYYY-MM-DD: a mute lasts its whole days after today, as the Go API counts them. */
export function lastDay(today: string, days: number): string {
  return days <= 0 ? '' : daysOn(today, days);
}
