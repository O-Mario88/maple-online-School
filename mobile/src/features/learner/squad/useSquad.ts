import type { Href } from 'expo-router';
import { useState } from 'react';

import { paperHref } from '@/features/learner/subjects/topic-workspace';
import { MODERATION_HELP, moderate, onTheBoard, type Period, rankMembers, REPORT_REACHED_NOBODY } from '@/lib/squad';
import type { MockData } from '@/mock';

export type Room = MockData['learner']['squadRoom'];
/** A squad; the API also names the mates who are off the leaderboard. */
export type Squad = Room['squads'][number] & { offBoard?: readonly string[] };
/** A message, and in the real app the moment it was sent. */
export type Message = Squad['chat'][number] & { readonly sent?: string };
export type SquadTab = 'Overview' | 'Chat' | 'Study Sessions' | 'Resources' | 'Tasks' | 'Members' | 'Settings' | 'Discover Squads';
export const TABS: readonly SquadTab[] = ['Overview', 'Chat', 'Study Sessions', 'Resources', 'Tasks', 'Members', 'Settings', 'Discover Squads'];

/**
 * What the real app's squad page calls. Each answers once the server has done it and rejects with the server's
 * reason when it has not. The design build passes none and keeps its sample behaviour.
 */
export interface SquadLive {
  /** Sends a message to the squad; the stored message then arrives with the squad's chat, unless it is held for a moderator. */
  send: (text: string) => Promise<{ held: boolean }>;
  setTask: (id: string, done: boolean) => Promise<void>;
  /** Tells the people who look after the squad; notified is false when the squad has nobody. */
  report: () => Promise<{ notified: boolean }>;
}

const LINK_WAITS = 'Your teacher looks at links first. The squad sees your message once it is kept.';
const TOAST_MS = 2600;
const NOW = '10:32 AM';
const NOBODY_TO_TELL = REPORT_REACHED_NOBODY;

const reasonOf = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Something went wrong. Please try again.');

const toggle = (list: readonly string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

/**
 * One squad room: tabs, the moderated chat, leaderboard period, and the learner's own actions. With live, a message,
 * a ticked task and a report go to the server and the page shows only what the server stored.
 */
export function useSquad(room: Room, squad: Squad, live?: SquadLive) {
  const [tab, setTab] = useState<SquadTab>('Overview');
  const [period, setPeriod] = useState<Period>('week');
  const [sent, setSent] = useState<readonly Message[]>([]);
  const [draft, setDraft] = useState('');
  const [held, setHeld] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [mine, setMine] = useState<readonly string[]>([]);
  const [reminders, setReminders] = useState<readonly string[]>([]);
  const [downloads, setDownloads] = useState<readonly string[]>([]);
  const [tasks, setTasks] = useState<readonly string[]>(squad.tasks.filter((t) => t.done).map((t) => t.id));
  const [toastText, setToastText] = useState<string | null>(null);
  const toast = (m: string) => {
    setToastText(m);
    setTimeout(() => setToastText((t) => (t === m ? null : t)), TOAST_MS);
  };
  const members = squad.members.map((id) => ({ id, ...room.people[id], scores: squad.scores[id] ?? { week: 0, month: 0 } }));
  return {
    squad,
    me: room.me,
    person: (id: string) => room.people[id],
    tab,
    setTab,
    period,
    setPeriod,
    board: rankMembers(onTheBoard(members, squad.offBoard), period),
    members,
    chat: [...squad.chat, ...sent],
    draft,
    setDraft: (t: string) => {
      setDraft(t);
      setHeld(null);
    },
    held,
    send: (): Promise<void> | void => {
      const m = moderate(draft);
      // With the server behind it, a link is sent and waits for a moderator.
      const link = live !== undefined && !m.ok && m.reason === 'link';
      if (!m.ok && !link) {
        setHeld(MODERATION_HELP[m.reason]);
        return;
      }
      if (!live) {
        if (!m.ok) return;
        setSent((s) => [...s, { id: `me-${s.length}`, who: room.me, time: NOW, text: m.text, reactions: {} }]);
        setDraft('');
        return;
      }
      if (sending) return;
      setSending(true);
      return live
        .send(m.ok ? m.text : draft.trim())
        .then(
          ({ held: waits }) => {
            setDraft('');
            if (waits) toast(LINK_WAITS);
          },
          (e: unknown) => setHeld(reasonOf(e)),
        )
        .finally(() => setSending(false));
    },
    /** Reaction counts including the learner's own taps. */
    reactions: (msg: Message) => {
      const out = { ...msg.reactions };
      for (const key of mine.filter((k) => k.startsWith(`${msg.id}:`))) {
        const emoji = key.slice(msg.id.length + 1);
        out[emoji] = (out[emoji] ?? 0) + 1;
      }
      return out;
    },
    reacted: (msg: Message, emoji: string) => mine.includes(`${msg.id}:${emoji}`),
    react: (msg: Message, emoji: string) => setMine((m) => toggle(m, `${msg.id}:${emoji}`)),
    reminded: (id: string) => reminders.includes(id),
    remind: (id: string, title: string) => {
      setReminders((r) => toggle(r, id));
      toast(reminders.includes(id) ? `Reminder for ${title} removed` : `We'll remind you 15 minutes before ${title}`);
    },
    downloaded: (id: string) => downloads.includes(id),
    download: (id: string, title: string) => {
      if (downloads.includes(id)) return;
      setDownloads((d) => [...d, id]);
      toast(`${title} saved for offline`);
    },
    taskDone: (id: string) => tasks.includes(id),
    toggleTask: (id: string): Promise<void> | void => {
      const done = !tasks.includes(id);
      setTasks((t) => toggle(t, id));
      if (!live) return;
      return live.setTask(id, done).catch((e: unknown) => {
        setTasks((t) => toggle(t, id));
        toast(reasonOf(e));
      });
    },
    /** Report a problem, from the squad's menu. */
    report: (): Promise<void> | void => {
      const thanks = `Thanks. ${squad.moderator} will review the squad chat.`;
      if (!live) {
        toast(thanks);
        return;
      }
      return live.report().then(
        (r) => toast(r.notified ? thanks : NOBODY_TO_TELL),
        (e: unknown) => toast(reasonOf(e)),
      );
    },
    /** Whether a member may invite others with the squad's join code. A squad its teacher made has none: the teacher places the learners. */
    canInvite: squad.code !== '',
    toast,
    toastText,
  };
}
export type SquadState = ReturnType<typeof useSquad>;

/** Where a resource of the squad opens: the book or video, the recorded lesson or the past paper its teacher gave. */
export function resourceHref(ref: string): Href {
  const [kind, id] = ref.split(':');
  if (kind === 'item' && id) return { pathname: '/learn/library/[id]', params: { id } };
  if (kind === 'lesson' && /^\d+$/.test(id ?? '')) return `/learn/lesson?id=${id}` as Href;
  const [board, subject, year] = (id ?? '').split('/');
  if (kind === 'paper' && Number(year) > 0) return paperHref({ board, subject, year: Number(year) });
  return '/learn/library';
}
