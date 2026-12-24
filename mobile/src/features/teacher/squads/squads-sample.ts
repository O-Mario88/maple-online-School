/**
 * The Study Squads page's sample, for the design build. What the teacher does is kept for the visit: a chat opened or
 * paused, a case decided, a learner reminded, a session ended. Nothing here is read by a real build.
 */
import { useMemo, useState } from 'react';

import { csv } from '@/lib/files/csv';
import { saveCsv } from '@/lib/files/save-csv';
import type { mock } from '@/mock';

import { type GroupMethod, type ProposedGroup, type Roster, sharesOf } from './squad-forms';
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
    upcoming: sample.upcoming,
    cases: sample.cases.map((c) => ({ ...c, decided: null })),
    tasks: sample.tasks.map((t) => ({ ...t, parts: t.parts.map((p) => ({ ...p, reminded: false })) })),
    live: sample.live,
    log: sample.log,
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

export function useSampleSquads(sample: Sample): { readonly view: SquadsView; readonly actions: SquadsActions } {
  const [view, setView] = useState<SquadsView>(() => sampleView(sample));
  const actions = useMemo<SquadsActions>(() => {
    const teacher = { ...sample.teacher, learner: false };
    const event = (v: SquadsView, kind: LogKind, squad: string, more: Partial<LogEvent> = {}): readonly LogEvent[] => [
      { id: `event-${v.log.length + 1}`, at: `${sample.today}${SAMPLE_TIME}`, kind, squad, by: teacher, from: null, to: null, reason: '', case: '', ...more },
      ...v.log,
    ];
    const say = (text: string, file: string) =>
      setView((v) => (v.live ? { ...v, live: { ...v.live, messages: [...v.live.messages, { id: v.live.messages.length + 1, by: { name: teacher.name, face: teacher.face }, teacher: true, time: '10:31', text, file }] } } : v));
    const added = (v: SquadsView, made: readonly Pick<Squad, 'name' | 'topic'>[], learners: readonly (readonly string[])[]): SquadsView => {
      const squads = made.map((m, i): Squad => ({
        ...m,
        id: `squad-${v.squads.length + i + 1}`,
        mark: 'book',
        members: sample.roster.learners.filter((l) => learners[i].includes(l.id)),
        chat: 'closed',
        setup: { classActive: true, learnersVerified: true, moderator: '', rulesSet: true, reporting: true, serverModeration: true, permissions: true },
      }));
      return squads.reduce((now, q) => ({ ...now, log: event(now, 'squad_created', q.id) }), { ...v, squads: [...v.squads, ...squads] });
    };
    return {
      create: async (squad) => setView((v) => added(v, [{ name: squad.name, topic: squad.topic }], [squad.learners])),
      suggest: async (method, topic, size) => proposeGroups(sample.roster, method, topic, size),
      makeGroups: async (groups) => setView((v) => added(v, groups.map(({ name, topic }) => ({ name: name.trim(), topic })), groups.map((g) => g.learners))),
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
        setView((v) => {
          const found = v.cases.find((c) => c.id === id);
          if (!found) return v;
          return { ...v, cases: v.cases.map((c) => (c.id === id ? { ...c, decided: { decision, note, by: teacher.name } } : c)), log: event(v, 'case_decided', found.squad, { case: id }) };
        }),
      remind: async (task, learner) => setView((v) => ({ ...v, tasks: v.tasks.map((t) => (t.id === task ? { ...t, parts: t.parts.map((p) => (p.by.name === learner ? { ...p, reminded: true } : p)) } : t)) })),
      startSession: async () => setView((v) => ({ ...v, live: sample.live })),
      endSession: async () => setView((v) => (v.live ? { ...v, live: null, log: event(v, 'session_ended', v.live.squad) } : v)),
      acknowledge: async (name) => setView((v) => (v.live ? { ...v, live: { ...v.live, people: v.live.people.map((p) => (p.by.name === name ? { ...p, hand: false } : p)) } } : v)),
      say: async (text) => say(text, ''),
      attach: async () => say('Here is the price list we worked from.', 'Price list.pdf'),
      exportLog: async (events) => saveCsv('study-squads-activity.csv', csv(logRows(events, sample.squads))),
    };
  }, [sample]);
  return { view, actions };
}
