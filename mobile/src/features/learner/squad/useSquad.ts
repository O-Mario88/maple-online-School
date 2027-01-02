import { type Href, router } from 'expo-router';
import { useState } from 'react';

import { paperHref } from '@/features/learner/subjects/topic-workspace';
import { pickFiles } from '@/features/learner/exams/apply/documentFiles';
import type { LocalFile } from '@/lib/network/feedback-media';
import { MODERATION_HELP, moderate, onTheBoard, type Period, rankMembers, REPORT_REACHED_NOBODY } from '@/lib/squad';
import type { MockData } from '@/mock';
import { toastMs } from '@/lib/toast';

type SampleRoom = MockData['learner']['squadRoom'];
type SampleSquad = SampleRoom['squads'][number];
export type Room = Omit<SampleRoom, 'squads'> & { squads: readonly Squad[] };
/** A study session. The API also says whether a call is open to join now, the name it is reminded by, how it is held, its question and the message that asks it. */
export type Session = SampleSquad['sessions'][number] & { readonly call?: boolean; readonly reminder?: string; readonly reminded?: boolean; readonly way?: string; readonly question?: string; readonly message?: string };
/** One of the squad's notices, each with a switch on its Settings tab. */
export type Notice = 'chat' | 'sessions' | 'goal';
export type Notices = Readonly<Record<Notice, boolean>>;
/** A task; group work the teacher gave has a page of its own, where it is handed in. */
export type Task = SampleSquad['tasks'][number] & { readonly link?: string };
/** The live class a squad was made from; `lesson_id` once its recording can be watched. */
export interface FromClass {
  readonly title: string;
  readonly at: string;
  readonly question: string;
  readonly lesson_id: number | null;
}
/**
 * A squad. The API also names the mates who are off the leaderboard, how many the squad holds, whether it takes files, what each looks after,
 * the workspace of its class's subject and which notices the learner wants.
 */
export type Squad = Omit<SampleSquad, 'sessions' | 'streak' | 'tasks' | 'from_class'> & {
  sessions: readonly Session[];
  streak: { days: number; week: readonly DayMark[] };
  tasks: readonly Task[];
  offBoard?: readonly string[];
  /** What each member looks after, as the teacher chose. */
  roles?: Readonly<Record<string, string>>;
  max?: number;
  files?: boolean;
  subject_key?: string;
  notices?: Notices;
  /** The learner chose to be in it, so may leave; and the last day they could come back by themselves, or ''. */
  can_leave?: boolean;
  rejoin_by?: string;
  from_class?: FromClass | null;
};
/** A day of the week: kept by the squad, today still open, gone without, or still to come. */
export type DayMark = SampleSquad['streak']['week'][number] | 'missed';
/** A page of a learner's working in the chat, and where the Go API answers with it. */
export interface SquadPage {
  readonly name: string;
  readonly path: string;
  /** A photograph; the rest are PDFs. */
  readonly image: boolean;
}
/** A message; in the real app also the moment it was sent, the learner's own reactions, the working sent with it, and whether that still waits for the teacher. */
export type Message = Squad['chat'][number] & { readonly sent?: string; readonly reacted?: readonly string[]; readonly files?: readonly SquadPage[]; readonly held?: boolean };
export type SquadTab = 'Overview' | 'Chat' | 'Study Sessions' | 'Resources' | 'Tasks' | 'Members' | 'Settings' | 'Discover Squads';
export const TABS: readonly SquadTab[] = ['Overview', 'Chat', 'Study Sessions', 'Resources', 'Tasks', 'Members', 'Settings', 'Discover Squads'];

export type AskToJoin = (slug: string, asking: boolean) => Promise<void>;

/**
 * What the real app's squad page calls. Each answers once the server has done it and rejects with the server's
 * reason when it has not. The design build passes none and keeps its sample behaviour.
 */
export interface SquadLive {
  /** Sends a message to the squad; the stored message then arrives with the squad's chat, unless it is held for a moderator. With `answers`, it answers that message. */
  send: (text: string, answers?: string) => Promise<{ held: boolean }>;
  setTask: (id: string, done: boolean) => Promise<void>;
  /** Tells the people who look after the squad; notified is false when the squad has nobody. */
  report: () => Promise<{ notified: boolean }>;
  /** Opens the session's call; rejects when it is not open to this learner now. */
  join: (session: string) => Promise<void>;
  /** A notice 15 minutes before the session, on or off. */
  remind: (item: string, on: boolean) => Promise<void>;
  /** Gives a reaction or takes it back; the message then carries the squad's reactions as the server counts them. */
  react: (message: string, emoji: string, on: boolean) => Promise<void>;
  setNotice: (notice: Notice, on: boolean) => Promise<void>;
  leave: () => Promise<void>;
  /** Asks to join another squad of the class, or takes it back. */
  ask: AskToJoin;
  /** Sends pages of the learner's working with these words. They join the chat as waiting for the teacher. */
  sendWorking: (text: string, pages: readonly LocalFile[], answers?: string) => Promise<void>;
}

/** As many pages in one message as in a scan of an assignment. */
export const MAX_PAGES = 6;
const WORKING_TYPES = ['image/jpeg', 'image/png', 'application/pdf'];
const TOO_MANY = `You can send up to ${MAX_PAGES} pages at a time.`;
/** What pages sent without a word are called. */
const ONLY_PAGES = 'My working';
const FILE_WAITS = 'Your teacher looks at your pages first. The squad sees them after that.';
const ADD_PAGES = 'Add a photo, a scan or a PDF of your work below.';
const NO_FILES = 'Your teacher has not opened this squad to files. The resources here are the ones your teacher gave.';
const TEACHER_PLANS = 'Your teacher plans the study sessions. They are listed here.';
const TEACHER_SETS = "Your teacher sets the squad's group work. It is listed here.";
const NO_VOICE = 'Voice notes are not available in squads yet. Write your message instead.';
const NO_OFFLINE = 'Saving a resource to use offline is not available yet. It opens while you are connected.';
/** The switches as a squad begins with them. */
const NOTICES: Notices = { chat: true, sessions: true, goal: false };
const LINK_WAITS = 'Your teacher looks at links first. The squad sees your message once it is kept.';
const NOW = '10:32 AM';
/** What a squad without a teacher says where its moderator is named. Its chat stays closed. */
export const NOBODY_MODERATES = 'No teacher looks after this squad yet, so its chat is closed.';
const NOBODY_TO_TELL = REPORT_REACHED_NOBODY;

const reasonOf = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Something went wrong. Please try again.');

const toggle = (list: readonly string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

/**
 * One squad room: tabs, the moderated chat, leaderboard period, and the learner's own actions. With live, a message,
 * a ticked task and a report go to the server and the page shows only what the server stored.
 */
export function useSquad(room: Room, squad: Squad, live?: SquadLive) {
  const [tab, showTab] = useState<SquadTab>('Overview');
  /** The message of the session's question the learner is answering; '' while they only write to the squad. */
  const [answers, setAnswers] = useState('');
  const setTab = (next: SquadTab) => {
    setAnswers('');
    showTab(next);
  };
  const [period, setPeriod] = useState<Period>('week');
  const [sent, setSent] = useState<readonly Message[]>([]);
  const [draft, setDraft] = useState('');
  const [held, setHeld] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  /** The pages of working the next message carries. */
  const [pages, setPages] = useState<readonly LocalFile[]>([]);
  const [mine, setMine] = useState<readonly string[]>([]);
  const [reminders, setReminders] = useState<readonly string[]>(squad.sessions.filter((x) => x.reminded).map((x) => x.id));
  const [downloads, setDownloads] = useState<readonly string[]>([]);
  const [tasks, setTasks] = useState<readonly string[]>(squad.tasks.filter((t) => t.done).map((t) => t.id));
  const [notices, setNotices] = useState<Notices>(squad.notices ?? NOTICES);
  const [toastText, setToastText] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const toast = (m: string) => {
    setToastText(m);
    setTimeout(() => setToastText((t) => (t === m ? null : t)), toastMs(m));
  };
  /** Whether the learner's own tap on a reaction is not yet what the message says. */
  const flipped = (msg: Message, emoji: string) => mine.includes(`${msg.id}:${emoji}`);
  const reacted = (msg: Message, emoji: string) => (msg.reacted?.includes(emoji) ?? false) !== flipped(msg, emoji);
  const members = squad.members.map((id) => ({ id, ...room.people[id], scores: squad.scores[id] ?? { week: 0, month: 0 } }));
  const takesPages = !live || squad.files === true;
  const clear = () => {
    setDraft('');
    setAnswers('');
    setPages([]);
  };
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
    answering: answers !== '',
    sending,
    send: (): Promise<void> | void => {
      const m = moderate(draft.trim() === '' && pages.length > 0 ? ONLY_PAGES : draft);
      // With the server behind it, a link is sent and waits for a moderator.
      const link = live !== undefined && !m.ok && m.reason === 'link';
      if (!m.ok && !link) {
        setHeld(MODERATION_HELP[m.reason]);
        return;
      }
      if (!live) {
        if (!m.ok) return;
        setSent((s) => [...s, { id: `me-${s.length}`, who: room.me, time: NOW, text: m.text, reactions: {}, ...(pages.length > 0 ? { image: { uri: pages[0].uri } as unknown as number } : {}) }]);
        clear();
        return;
      }
      if (sending) return;
      setSending(true);
      const words = m.ok ? m.text : draft.trim();
      const re = answers ? [answers] : [];
      const going = pages.length > 0 ? live.sendWorking(words, pages, ...re).then(() => FILE_WAITS) : live.send(words, ...re).then(({ held: waits }) => (waits ? LINK_WAITS : ''));
      return going
        .then(
          (waits) => {
            clear();
            if (waits) toast(waits);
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
        out[emoji] = (out[emoji] ?? 0) + (reacted(msg, emoji) ? 1 : -1);
      }
      return out;
    },
    reacted,
    react: (msg: Message, emoji: string): Promise<void> | void => {
      const key = `${msg.id}:${emoji}`;
      // One tap at a time: a second one waits for the server's answer to the first.
      if (live && mine.includes(key)) return;
      setMine((m) => toggle(m, key));
      if (!live) return;
      return live
        .react(msg.id, emoji, !reacted(msg, emoji))
        .catch((e: unknown) => toast(reasonOf(e)))
        .finally(() => setMine((m) => m.filter((k) => k !== key)));
    },
    notice: (n: Notice) => notices[n],
    setNotice: (n: Notice): Promise<void> | void => {
      const on = !notices[n];
      setNotices((x) => ({ ...x, [n]: on }));
      if (!live) return;
      return live.setNotice(n, on).catch((e: unknown) => {
        setNotices((x) => ({ ...x, [n]: !on }));
        toast(reasonOf(e));
      });
    },
    /** Whether the page's figures are the squad's own practice, and its controls the server's. */
    real: live !== undefined,
    /** Working goes with a message: photographs or PDFs the learner chooses, or pages the camera takes one after another. */
    pages,
    /** Says why this squad takes no pages; true when it does. */
    takesPages: (): boolean => {
      if (!takesPages) toast(NO_FILES);
      return takesPages;
    },
    choosePages: async (): Promise<void> => {
      try {
        const chosen = await pickFiles(true, WORKING_TYPES);
        if (pages.length + chosen.length > MAX_PAGES) toast(TOO_MANY);
        setHeld(null);
        setPages((now) => [...now, ...chosen].slice(0, MAX_PAGES));
      } catch {
        toast('Could not open your files. Please try again.');
      }
    },
    addPage: async (page: LocalFile): Promise<boolean | string> => {
      if (pages.length >= MAX_PAGES) return TOO_MANY;
      setHeld(null);
      setPages((now) => [...now, page]);
      return true;
    },
    dropPage: (uri: string) => setPages((now) => now.filter((p) => p.uri !== uri)),
    voice: () => toast(live ? NO_VOICE : 'Hold to record a voice note in the app'),
    /** The Quick Actions a learner's squad page draws. Sessions and group work are the teacher's to make. */
    startSession: () => {
      if (!live) return router.push('/learn/live-room');
      setTab('Study Sessions');
      toast(TEACHER_PLANS);
    },
    shareResource: () => {
      if (live && squad.files) {
        setTab('Chat');
        toast(ADD_PAGES);
        return;
      }
      setTab('Resources');
      if (live) toast(NO_FILES);
    },
    createTask: () => {
      setTab('Tasks');
      if (live) toast(TEACHER_SETS);
    },
    /** Practice in the squad's own subject. */
    practise: () => router.push(live && squad.subject_key ? (`/learn/subjects/${squad.subject_key}?tab=exercises` as Href) : '/learn/paper'),
    reminded: (id: string) => reminders.includes(id),
    remind: ({ id, title, reminder }: Session): Promise<void> | void => {
      const on = !reminders.includes(id);
      const done = () => toast(on ? `We'll remind you 15 minutes before ${title}` : `Reminder for ${title} removed`);
      setReminders((r) => toggle(r, id));
      if (!live) {
        done();
        return;
      }
      return live.remind(reminder ?? '', on).then(() => {
        // Asking for one switches the squad's reminders on.
        if (on) setNotices((x) => ({ ...x, sessions: true }));
        done();
      }, (e: unknown) => {
        setReminders((r) => toggle(r, id));
        toast(reasonOf(e));
      });
    },
    /** Join a session: its call while that is open, or the squad's chat, where its question is answered in writing. */
    join: (session: Session): Promise<void> | void => {
      if (!live) {
        router.push('/learn/live-room');
        return;
      }
      if (!session.call) {
        setTab('Chat');
        setAnswers(session.message ?? '');
        return;
      }
      return live.join(session.id).catch((e: unknown) => toast(reasonOf(e)));
    },
    downloaded: (id: string) => downloads.includes(id),
    download: (id: string, title: string) => {
      if (live) {
        toast(NO_OFFLINE);
        return;
      }
      if (downloads.includes(id)) return;
      setDownloads((d) => [...d, id]);
      toast(`${title} saved for offline`);
    },
    taskDone: (id: string) => tasks.includes(id),
    toggleTask: (id: string): Promise<void> | void => {
      const link = squad.tasks.find((t) => t.id === id)?.link;
      if (link) return router.push(link as Href);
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
    /** Whether the learner may leave. One their teacher placed talks to the teacher instead. */
    canLeave: live !== undefined && squad.can_leave === true,
    leaving,
    askToLeave: setLeaving,
    leave: () => (live ? live.leave() : Promise.resolve()),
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
