/**
 * The Study Squads page's sample, for the design build. What the teacher does is kept for the visit: a chat opened or
 * paused, a case decided, a learner reminded, a session ended. Nothing here is read by a real build.
 */
import { useMemo, useState } from 'react';

import { csv } from '@/lib/files/csv';
import { saveCsv } from '@/lib/files/save-csv';
import type { mock } from '@/mock';

import { type GroupMethod, type NewSquad, type ProposedGroup, type Roster, type RosterLearner, sharesOf } from './squad-forms';
import { lastDay, newRoom, type Rooms, sampleRooms, withJoined, withMember, withMessage, without, withoutAsk, withResource } from './squad-room-sample';
import type { RoomActions, SquadRoom } from './squad-room';
import { shortTitle } from './squad-sessions';
import { type ChatState, type LogEvent, type LogKind, logRows, readyToOpen, type Squad, squadOf, type SquadsActions, type SquadsView } from './squads-page';

type Sample = typeof mock.teacher.studySquads;

export function sampleView(sample: Sample): SquadsView {
  return {
    roster: sample.roster,
    today: sample.today,
    classes: sample.classes,
    className: sample.classes[0],
    subjects: sample.subjects,
    subject: sample.subjects[0],
    squads: sample.squads,
    offers: sample.offers,
    upcoming: sample.upcoming,
    sessions: sample.sessions,
    now: new Date(sample.now),
    cases: sample.cases.map((c) => ({ ...c, decided: null })),
    tasks: sample.tasks.map((t) => ({ ...t, parts: t.parts.map((p) => ({ ...p, reminded: false })) })),
    live: sample.live,
    log: sample.log,
    room: null,
  };
}

/** Why a method put learners together, for the teacher alone. */
const WHY: Readonly<Record<GroupMethod, string>> = {
  manual: '',
  random: '',
  mixed: 'Learners at different levels on this topic, so they can explain it to one another.',
  gaps: 'These learners’ last assessed work showed the same difficulty.',
  project: 'Even in number, so each learner can carry a role.',
  revision: 'These learners have the same topics left to revise.',
  recommended: 'Suggested from assessed work on this topic. You decide.',
};

/** The sample's proposal: the class dealt out in turn, so the same choice always gives the same squads. */
export function proposeGroups(roster: Roster, method: GroupMethod, topic: string, size: number): readonly ProposedGroup[] {
  const shares = sharesOf(roster.learners.length, size);
  return shares.map((_, i) => ({
    name: `${topic} ${i + 1}`,
    topic,
    why: WHY[method],
    learners: roster.learners.filter((__, at) => at % shares.length === i).map((l) => l.id),
  }));
}

/** When the sample's own events happen: just after the last the mockup draws. */
const SAMPLE_TIME = 'T15:16:00+03:00';

const CHAT_EVENT: Readonly<Record<ChatState, LogKind>> = { open: 'chat_opened', paused: 'chat_paused', closed: 'chat_closed' };

interface State {
  readonly view: SquadsView;
  readonly rooms: Rooms;
  /** The squad whose workspace is open. */
  readonly open: string | null;
}

export function useSampleSquads(sample: Sample, startSquad: string | null = null): { readonly view: SquadsView; readonly actions: SquadsActions } {
  const [state, setState] = useState<State>(() => ({ view: sampleView(sample), rooms: sampleRooms(sample), open: startSquad }));
  const actions = useMemo<SquadsActions>(() => {
    const setView = (change: (v: SquadsView) => SquadsView) => setState((now) => ({ ...now, view: change(now.view) }));
    const teacher = { ...sample.teacher, learner: false };
    const event = (v: SquadsView, kind: LogKind, squad: string, more: Partial<LogEvent> = {}): readonly LogEvent[] => [
      { id: `event-${v.log.length + 1}`, at: `${sample.today}${SAMPLE_TIME}`, kind, squad, by: teacher, from: null, to: null, reason: '', case: '', ...more },
      ...v.log,
    ];
    const said = (text: string, file: string) =>
      setView((v) => (v.live ? { ...v, live: { ...v.live, messages: [...v.live.messages, { id: v.live.messages.length + 1, by: { name: teacher.name, face: teacher.face }, teacher: true, time: '10:31', text, file }] } } : v));
    const roster = (ids: readonly string[]): readonly RosterLearner[] => ids.map((id) => sample.members.find((m) => m.id === id) ?? sample.roster.learners.find((l) => l.id === id)).filter((l) => l !== undefined);

    interface Made {
      readonly name: string;
      readonly topic: string;
      readonly learners: readonly string[];
      readonly from?: NewSquad;
      /** Made from a live class: its teacher moderates it and its chat is open. */
      readonly open?: boolean;
    }
    const add = (made: readonly Made[]) =>
      setState((now) =>
        made.reduce<State>((at, m) => {
          const members = roster(m.learners);
          const squad: Squad = { id: `squad-${Object.keys(at.rooms).length + 1}`, name: m.name, topic: m.topic, mark: 'book', members, chat: m.open ? 'open' : 'closed', setup: { classActive: true, learnersVerified: true, moderator: m.open ? teacher.name : '', rulesSet: true, reporting: true, serverModeration: true, permissions: true } };
          return { ...at, view: { ...at.view, squads: [...at.view.squads, squad], log: event(at.view, 'squad_created', squad.id) }, rooms: { ...at.rooms, [squad.id]: newRoom(sample, squad, members, m.from) } };
        }, now),
      );

    /** Change the open room; what its members and name now are is what the squad's row shows, and `log` tells what happened. */
    const inRoom = (change: (r: SquadRoom) => SquadRoom, log?: (r: SquadRoom) => readonly [LogKind, Partial<LogEvent>?]) =>
      setState((now) => {
        const room = now.open ? now.rooms[now.open] : undefined;
        if (!room) return now;
        const next = change(room);
        const happened = log?.(room);
        return {
          ...now,
          rooms: { ...now.rooms, [room.squad]: next },
          view: {
            ...now.view,
            squads: now.view.squads.map((q) => (q.id === room.squad ? { ...q, name: next.settings.name, members: next.members } : q)),
            log: happened ? event(now.view, happened[0], room.squad, happened[1]) : now.view.log,
          },
        };
      });

    const room: RoomActions = {
      post: async (text, pinned) =>
        inRoom((r) => ({ ...r, messages: [...r.messages, { id: 1000 + r.messages.length, by: { name: teacher.name, face: teacher.face }, teacher: true, day: sample.today, time: '3:16 PM', text, file: '', state: 'shown', pinned, verified: false, correction: '' }] })),
      pin: async (id, pinned) => inRoom((r) => withMessage(r, id, { pinned })),
      verify: async (id, verified) => inRoom((r) => withMessage(r, id, { verified, ...(verified ? { correction: '' } : {}) })),
      correct: async (id, correction) => inRoom((r) => withMessage(r, id, { correction, verified: false })),
      remove: async (id, note) => inRoom((r) => withMessage(r, id, { state: 'removed', pinned: false }), () => ['message_removed', { reason: note }]),
      escalate: async (id, note) => inRoom((r) => withMessage(r, id, { state: 'held', pinned: false }), () => ['case_decided', { reason: note }]),
      restore: async (id) => inRoom((r) => withMessage(r, id, { state: 'shown' }), () => ['message_restored']),
      mute: async (id, days) => inRoom((r) => withMember(r, id, { mutedUntil: lastDay(sample.today, days) }), () => [days > 0 ? 'member_muted' : 'member_unmuted']),
      setRole: async (id, role) => inRoom((r) => withMember(r, id, { role })),
      add: async (ids) => inRoom((r) => withJoined(r, roster(ids)), () => ['member_added']),
      invite: async ({ learners, by }) => inRoom((r) => ({ ...r, invited: [...learners.map((learner) => ({ learner, status: 'open' as const, by })), ...r.invited] })),
      letIn: async (id) => inRoom((r) => withJoined(withoutAsk(r, id), roster(r.asking.filter((a) => a.id === id).map((a) => a.learner))), () => ['member_added']),
      notNow: async (id) => inRoom((r) => withoutAsk(r, id)),
      drop: async (id) => inRoom((r) => without(r, id), () => ['member_removed']),
      transfer: async (id, to) => {
        inRoom((r) => without(r, id), () => ['member_removed']);
        setState((now) => {
          const other = now.rooms[to];
          if (!other) return now;
          const next = withJoined(other, roster([id]));
          return { ...now, rooms: { ...now.rooms, [to]: next }, view: { ...now.view, squads: now.view.squads.map((q) => (q.id === to ? { ...q, members: next.members } : q)), log: event(now.view, 'member_added', to) } };
        });
      },
      giveResource: async (id) => inRoom((r) => r.library.filter((x) => x.id === id).reduce(withResource, r)),
      takeResource: async (id) => inRoom((r) => ({ ...r, resources: r.resources.filter((x) => x.id !== id) })),
      save: async (settings) => inRoom((r) => ({ ...r, settings: { ...settings, name: settings.name.trim() } }), () => ['settings_changed']),
      end: async (reason) =>
        setState((now) => ({ ...now, open: null, view: { ...now.view, log: now.open ? event(now.view, 'squad_ended', now.open, { reason }) : now.view.log, squads: now.view.squads.filter((q) => q.id !== now.open) } })),
    };

    return {
      create: async (squad) => add([{ name: squad.name, topic: squad.topic, learners: squad.learners, from: squad }]),
      suggest: async (method, topic, size) => proposeGroups(sample.roster, method, topic, size),
      makeGroups: async (groups) => add(groups.map((g) => ({ name: g.name.trim(), topic: g.topic, learners: g.learners }))),
      openFromClass: async (session, _topic, groups) => {
        const offer = sample.offers.find((o) => o.session === session);
        if (!offer) return;
        setView((v) => ({ ...v, offers: v.offers.filter((o) => o.session !== session) }));
        add(groups.map((learners, i) => ({ name: groups.length === 1 ? offer.title : `${offer.title}, squad ${i + 1}`, topic: offer.topic, learners, open: true })));
      },
      pickClass: (className) => setView((v) => ({ ...v, className })),
      pickSubject: (subject) => setView((v) => ({ ...v, subject })),
      moderate: async (id) => setView((v) => ({ ...v, squads: v.squads.map((s) => (s.id === id ? { ...s, setup: { ...s.setup, moderator: teacher.name } } : s)) })),
      setChat: async (id, chat, reason) =>
        setView((v) => {
          const squad = squadOf(v.squads, id);
          if (!squad || (chat === 'open' && !readyToOpen(squad))) return v;
          return { ...v, squads: v.squads.map((s) => (s.id === id ? { ...s, chat } : s)), log: event(v, CHAT_EVENT[chat], id, { from: squad.chat, to: chat, reason }) };
        }),
      decide: async (id, decision, note) =>
        setState((now) => {
          const found = now.view.cases.find((c) => c.id === id);
          if (!found) return now;
          const about = found.thread.find((m) => m.reported);
          const held = now.rooms[found.squad];
          const state = decision === 'keep' ? 'shown' : decision === 'remove' ? 'removed' : 'held';
          return {
            ...now,
            rooms: held && about ? { ...now.rooms, [found.squad]: withMessage(held, about.id, { state }) } : now.rooms,
            view: { ...now.view, cases: now.view.cases.map((c) => (c.id === id ? { ...c, decided: { decision, note, by: teacher.name } } : c)), log: event(now.view, 'case_decided', found.squad, { case: id }) },
          };
        }),
      remind: async (task, learner) => setView((v) => ({ ...v, tasks: v.tasks.map((t) => (t.id === task ? { ...t, parts: t.parts.map((p) => (p.by.name === learner ? { ...p, reminded: true } : p)) } : t)) })),
      planSession: async (p) =>
        setView((v) => ({
          ...v,
          sessions: [...v.sessions, { id: `session-${v.sessions.length + 1}`, squad: p.squad, title: shortTitle(p.skill), question: p.question.trim(), start: p.start, minutes: p.minutes, closes: p.closes, call: p.call, answered: [], notYet: squadOf(v.squads, p.squad)?.members.map((m) => m.name) ?? [] }],
        })),
      moveSession: async ({ id }, to) => setView((v) => ({ ...v, sessions: v.sessions.map((e) => (e.id === id ? { ...e, ...to } : e)) })),
      cancelSession: async ({ id }) => setView((v) => ({ ...v, sessions: v.sessions.filter((e) => e.id !== id) })),
      closeSession: async ({ id, squad }) => setView((v) => ({ ...v, sessions: v.sessions.filter((e) => e.id !== id), log: event(v, 'session_ended', squad) })),
      startSession: async () => setView((v) => ({ ...v, live: sample.live })),
      endSession: async () => setView((v) => (v.live ? { ...v, live: null, log: event(v, 'session_ended', v.live.squad) } : v)),
      acknowledge: async (name) => setView((v) => (v.live ? { ...v, live: { ...v.live, people: v.live.people.map((p) => (p.by.name === name ? { ...p, hand: false } : p)) } } : v)),
      say: async (text) => said(text, ''),
      attach: async () => said('Here is the price list we worked from.', 'Price list.pdf'),
      openRoom: async (open) => setState((now) => ({ ...now, open })),
      room,
      exportLog: async (events) => saveCsv('study-squads-activity.csv', csv(logRows(events, sample.squads))),
    };
  }, [sample]);
  const view = useMemo(() => ({ ...state.view, room: (state.open && state.rooms[state.open]) || null }), [state]);
  return { view, actions };
}
