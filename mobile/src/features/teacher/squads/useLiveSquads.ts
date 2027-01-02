/**
 * The Study Squads page on real data. Each action settles once the server has stored it and the page has read the
 * result back, and rejects with the server's own words, which the page shows; nothing is shown as done before then.
 */
import { hashKey, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Linking } from 'react-native';

import { API_URL } from '@/lib/api/client';
import { csv } from '@/lib/files/csv';
import { saveCsv } from '@/lib/files/save-csv';

import type { RoleTo } from './squads-api';
import { roomQuery, rosterQuery, SQUADS_KEY, squadWrites, useClassOffers, useSquadCases, useSquadList, useSquadLog, useSquadRoom, useSquadRoster, useSquadSessions, useSquadTasks } from './squads-api';
import { type ApiRoster, type Choice, choiceFor, fromClassBody, groupsBody, newSquadBody, nextOf, roomOf, sessionBody, settingsBody, suggestBody, squadsViewOf, timesBody } from './squads-live';
import { MUTE_DAYS, ROLES, type RoomActions } from './squad-room';
import { logRows, type SquadsActions, type SquadsView } from './squads-page';

export type LiveSquads =
  | { readonly state: 'loading' }
  | { readonly state: 'failed'; readonly message: string; readonly retry: () => void }
  | { readonly state: 'ready'; readonly view: SquadsView; readonly actions: SquadsActions };

/** What the log keeps when a learner is taken out on the Members tab, which asks for no reason. */
const TAKEN_OUT = 'Removed on the squad’s Members tab.';
const NO_SESSION = 'The session runs in Microsoft Teams, so this is done there.';
const NONE_PLANNED = 'No study session is planned for this class.';
const noSession = async (): Promise<never> => {
  throw new Error(NO_SESSION);
};

const roleOf = (role: string): RoleTo => ROLES.find((r) => r === role) ?? '';
const daysOf = (days: number) => MUTE_DAYS.find((d) => d === days) ?? 0;

/** `plan` is a squad a session is about to be planned for: the page shows its class. */
export function useLiveSquads(startSquad: number | null = null, plan: number | null = null): LiveSquads {
  const client = useQueryClient();
  const list = useSquadList();
  const cases = useSquadCases();
  const tasks = useSquadTasks();
  const log = useSquadLog();
  const sessions = useSquadSessions();
  const offers = useClassOffers();
  const [picked, setPicked] = useState<{ readonly name: string; readonly subject: string } | null>(null);
  const [open, setOpen] = useState<number | null>(startSquad);

  const choices = useMemo<readonly Choice[]>(() => list.data?.classes ?? [], [list.data]);
  const squads = useMemo(() => list.data?.squads ?? [], [list.data]);
  const openClass = squads.find((q) => q.id === (open ?? plan))?.class_id;
  const choice = (picked && choiceFor(choices, picked.name, picked.subject)) ?? choices.find((c) => c.id === openClass) ?? choices[0] ?? null;
  const roster = useSquadRoster(choice?.own ? choice.id : null);
  const room = useSquadRoom(open);
  const rosterNow = choice?.own ? (roster.data ?? null) : null;

  const actions = useMemo<SquadsActions>(() => {
    /** Read the page again after a write, so it shows what the server now holds. */
    const stored = async (write: Promise<unknown>): Promise<void> => {
      await write;
      await client.invalidateQueries({ queryKey: SQUADS_KEY });
    };
    const ofClass = (): ApiRoster => {
      if (!rosterNow) throw new Error('Only the class’s teacher makes its study squads.');
      return rosterNow;
    };
    const here = (): number => {
      if (open === null) throw new Error('No squad is open.');
      return open;
    };
    const settingsNow = () => {
      const now = client.getQueryData<Awaited<ReturnType<ReturnType<typeof roomQuery>['queryFn']>>>(roomQuery(here()).queryKey);
      if (!now) throw new Error('Could not load the squad.');
      return now.detail.settings;
    };
    /** Show another class once its learners are read, so a form never opens on the last class's. */
    const pick = (next: Choice | null) => {
      if (!next) return;
      const show = () => setPicked({ name: next.name, subject: next.subject });
      if (next.own) void client.ensureQueryData(rosterQuery(next.id)).then(show, show);
      else show();
    };
    const roomActions: RoomActions = {
      post: async (text, pinned) => {
        const squad = here();
        await stored(squadWrites.post(squad, text).then(({ id }) => (pinned ? squadWrites.pin(squad, id, true) : undefined)));
      },
      pin: async (message, on) => stored(squadWrites.pin(here(), message, on)),
      verify: async (message, on) => stored(squadWrites.verify(here(), message, on)),
      correct: async (message, correction) => stored(squadWrites.correct(here(), message, correction)),
      remove: async (message, note) => stored(squadWrites.remove(here(), message, note)),
      escalate: async (message, note) => stored(squadWrites.escalate(here(), message, note)),
      restore: async (message) => stored(squadWrites.restore(here(), message)),
      mute: async (learner, days) => stored(squadWrites.mute(here(), Number(learner), daysOf(days))),
      setRole: async (learner, role) => stored(squadWrites.setRole(here(), Number(learner), roleOf(role))),
      add: async (learners) => stored(squadWrites.add(here(), learners.map(Number))),
      invite: async ({ learners, purpose, instead, by }) => stored(squadWrites.invite(here(), { learner_ids: learners.map(Number), purpose, alternative: instead, respond_by: by })),
      letIn: async (request) => stored(squadWrites.answer(here(), request, 'add', '')),
      notNow: async (request, word) => stored(squadWrites.answer(here(), request, 'not_now', word)),
      drop: async (learner) => stored(squadWrites.drop(here(), Number(learner), TAKEN_OUT)),
      transfer: async (learner, to) => stored(squadWrites.move(here(), Number(learner), Number(to))),
      giveResource: async (ref) => stored(squadWrites.give(here(), ref)),
      takeResource: async (ref) => stored(squadWrites.take(here(), ref)),
      save: async (settings) => stored(squadWrites.save(here(), settingsBody(settings, rosterNow, settingsNow()))),
      end: async (reason) => {
        const ended = here();
        await squadWrites.end(ended, reason);
        // The ended squad can no longer be opened: leave it, and read everything again but its room.
        setOpen(null);
        const room = hashKey(roomQuery(ended).queryKey);
        await client.invalidateQueries({ queryKey: SQUADS_KEY, predicate: (q) => q.queryHash !== room });
      },
    };
    return {
      create: async (squad) => stored(squadWrites.create(newSquadBody(squad, ofClass()))),
      suggest: async (method, topic, size) => {
        if (method === 'manual') return [];
        const { groups } = await squadWrites.suggest(suggestBody(method, topic, size, ofClass()));
        return groups.map((g) => ({ name: g.name, topic, why: g.why, learners: g.learner_ids.map(String) }));
      },
      makeGroups: async (groups, size) => stored(squadWrites.makeGroups(groupsBody(groups, size, ofClass()))),
      openFromClass: async (session, topic, groups) => stored(squadWrites.openFromClass(Number(session), fromClassBody(topic, groups, ofClass()))),
      pickClass: (name) => pick(choiceFor(choices, name, choice?.subject ?? '')),
      pickSubject: (subject) => pick(choiceFor(choices, choice?.name ?? '', subject)),
      moderate: async (squad) => stored(squadWrites.moderate(Number(squad))),
      setChat: async (squad, chat, reason) => stored(squadWrites.setChat(Number(squad), chat, reason)),
      decide: async (item, decision, note) => stored(squadWrites.decide(Number(item), decision, note)),
      remind: async (task, learner) => {
        const [squad, activity] = task.split(':').map(Number);
        await stored(squadWrites.remind(squad, activity, Number(learner)));
      },
      planSession: async (session, anyway) => stored(squadWrites.planSession(Number(session.squad), sessionBody(session, anyway))),
      moveSession: async (session, to, anyway) => {
        const [squad, id] = [Number(session.squad), Number(session.id)];
        // The list never carries a call's link, and a move without one would put the session in writing.
        const call = session.call ? { meeting_link: (await squadWrites.openCall(squad, id)).link, lobby_checked: true } : {};
        await stored(squadWrites.moveSession(squad, id, { ...timesBody(to, anyway), ...call }));
      },
      cancelSession: async (session) => stored(squadWrites.cancelSession(Number(session.squad), Number(session.id))),
      closeSession: async (session, words) => stored(squadWrites.closeSession(Number(session.squad), Number(session.id), { summary: words.summary.trim(), unresolved: words.unresolved.trim(), next_action: words.next.trim() })),
      startSession: async () => {
        const first = nextOf(squads.filter((q) => q.class_id === choice?.id));
        if (!first) throw new Error(NONE_PLANNED);
        const { link } = await squadWrites.openCall(first.squad, first.next.id);
        await Linking.openURL(link);
      },
      endSession: noSession,
      acknowledge: noSession,
      say: noSession,
      attach: null,
      openRoom: async (squad) => {
        if (squad !== null) await client.fetchQuery(roomQuery(Number(squad)));
        setOpen(squad === null ? null : Number(squad));
      },
      room: roomActions,
      // Every event carries its squad's name, one that has ended too.
      exportLog: async (events) => saveCsv('study-squads-activity.csv', csv(logRows(events, []))),
    };
  }, [client, choices, choice, open, rosterNow, squads]);

  const view = useMemo(() => {
    if (!list.data || !cases.data || !tasks.data || !log.data || !sessions.data || !offers.data) return null;
    const opened = open !== null && room.data?.detail.id === open ? roomOf(room.data.detail, room.data.study, room.data.progress, room.data.invited, room.data.asking, API_URL) : null;
    return squadsViewOf({ choices, choice, squads, cases: cases.data, tasks: tasks.data, events: log.data, sessions: sessions.data, offers: offers.data, roster: rosterNow, room: opened, base: API_URL, now: new Date() });
  }, [list.data, cases.data, tasks.data, log.data, sessions.data, offers.data, choices, choice, squads, rosterNow, open, room.data]);

  const reads = [list, cases, tasks, log, sessions, offers, ...(choice?.own ? [roster] : [])];
  // A page that has been read keeps standing when a later read fails; the next one brings it up to date.
  const failed = reads.find((r) => r.error && !r.data);
  if (failed) return { state: 'failed', message: failed.error?.message ?? 'Could not load your study squads.', retry: () => reads.forEach((r) => void r.refetch()) };
  if (!view || (choice?.own && !rosterNow)) return { state: 'loading' };
  return { state: 'ready', view, actions };
}
