import { router } from 'expo-router';
import { useState } from 'react';

import type { ClassesHub, HubCampRow, HubLiveClass, HubSession, HubTutor } from '@/lib/classes-hub/hub';
import { addDays, addMinutes, addMonths, dayDot, sessionAction, type SessionKind } from '@/lib/live-hub';

export type Hub = ClassesHub;
export type Session = HubSession;
export type Tutor = HubTutor;
export type TabKey = 'all' | SessionKind | 'recordings';
export type View = 'week' | 'month';

export const TABS: readonly { key: TabKey; label: string; phone?: string }[] = [
  { key: 'all', label: 'My Schedule', phone: 'My Schedule' },
  { key: 'school', label: 'School Classes', phone: 'School' },
  { key: 'bootcamp', label: 'My Bootcamps', phone: 'Bootcamps' },
  { key: 'tutor', label: 'Instant Tutors', phone: 'Tutors' },
  { key: 'recordings', label: 'Recordings' },
];

/** A learner's recordings are a tab of Video Lessons (Edwin, 1 Jan 2027); a parent, who has no such page, keeps them here. */
export const hubTabsFor = (portal: string | null) => (portal === 'learner' ? TABS.filter((t) => t.key !== 'recordings') : TABS);

/** The tab an address opens (/learn/live?tab=bootcamp), or My Schedule. */
export function hubTabFrom(param: unknown): TabKey {
  return TABS.find((t) => t.key === param)?.key ?? 'all';
}

/**
 * What the hub's buttons do. The sample build opens the design's room and lesson pages and books
 * on the page; real builds pass these to open meeting rooms and replays and book through the API.
 */
export interface HubOps {
  join: (x: Session | HubLiveClass) => void;
  watch: (x: Session) => void;
  joinCamp: (b: HubCampRow) => void;
  /** Books a rescue paid by mobile money; true once it is booked (real builds wait for the payment), false if it couldn't. */
  book: (t: Tutor, pay: HubPay) => Promise<boolean>;
  /** Sets or clears a reminder, or adds a "this week" session to the calendar; false if it couldn't. */
  remind: (x: Remindable, on: boolean) => Promise<boolean>;
  add: (x: Session, on: boolean) => Promise<boolean>;
  /** Books a place in a tutoring session a teacher scheduled, paid by mobile money; false if it couldn't. */
  enrol: (x: Session, pay: HubPay) => Promise<boolean>;
}

/** How a rescue is paid there and then: MTN or Airtel mobile money, from this number. */
export type HubPay = { method: 'mtn_momo' | 'airtel_money'; phone: string };

/** Anything with a Remind Me button. */
export type Remindable = { id: string; remindItem?: string };

type Ids = readonly string[];

/**
 * A list of ids the page changes at once, that follows the hub's list when that changes (real builds
 * refetch after a save, so the page ends on what the API says).
 */
function useSynced(from: Ids | undefined): [Ids, (f: (ids: Ids) => Ids) => void] {
  const base = from ?? [];
  const key = base.join();
  const [state, setState] = useState({ key, ids: base });
  const ids = state.key === key ? state.ids : base;
  return [ids, (f) => setState((s) => ({ key, ids: f(s.key === key ? s.ids : base) }))];
}

const byStart = (a: Session, b: Session) => (a.day + a.start).localeCompare(b.day + b.start);

/** The hub's state: the tab, the chosen day and view, reminders, sessions added from "this week" and booked tutors. */
export function useLiveHub(hub: Hub, ops?: HubOps, startTab: TabKey = 'all') {
  const [tab, setTab] = useState<TabKey>(startTab);
  // A link to another tab of this page can arrive while the page is already open (a notification on a phone).
  const [arrivedAt, setArrivedAt] = useState(startTab);
  if (arrivedAt !== startTab) {
    setArrivedAt(startTab);
    setTab(startTab);
  }
  const [day, setDay] = useState(hub.now.day);
  const [view, setView] = useState<View>('week');
  const [reminders, setReminders] = useSynced(hub.reminded);
  const [added, setAdded] = useSynced(hub.added);
  const [booked, setBooked] = useState<readonly Session[]>([]);
  const [booking, setBooking] = useState<Tutor | null>(null);
  const [enrolling, setEnrolling] = useState<Session | null>(null);
  const [paying, setPaying] = useState(false);
  const [pay, setPay] = useState<HubPay>({ method: 'mtn_momo', phone: '' });

  const all = [...hub.sessions, ...hub.thisWeek.filter((x) => added.includes(x.id)), ...booked];
  const action = (x: { day: string; start: string; end: string }) => sessionAction(x, hub.now);
  // Instant Tutors also lists the tutoring sessions open to the learner on that day.
  const listed = tab === 'tutor' ? [...all, ...(hub.offers ?? [])] : all;
  const list =
    tab === 'recordings'
      ? all.filter((x) => x.recording && action(x) === 'ended').sort(byStart)
      : listed.filter((x) => x.day === day && (tab === 'all' || x.kind === tab)).sort(byStart);
  const toggle = (ids: readonly string[], id: string) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
  /** Flips an id on the page at once; real builds save it and flip it back if that fails. */
  const flip = (set: (f: (ids: readonly string[]) => readonly string[]) => void, id: string, save?: () => Promise<boolean>) => {
    set((ids) => toggle(ids, id));
    void save?.().then((ok) => (ok ? undefined : set((ids) => toggle(ids, id))));
  };

  /** The sample books on the page: a 15-minute rescue that starts now, on today's schedule. */
  const bookHere = (t: Tutor) => {
    const start = hub.now.time;
    const session: Session = {
      id: `rescue-${t.id}`,
      day: hub.now.day,
      start,
      end: addMinutes(start, hub.sessionMinutes),
      kind: 'tutor',
      title: `Homework Rescue: ${t.subject}`,
      short: `Rescue: ${t.subject}`,
      teacher: t.name,
      context: `Instant Tutor • ${hub.sessionMinutes} min`,
      icon: t.icon,
    };
    setBooked((b) => [...b.filter((x) => x.id !== session.id), session]);
  };

  return {
    tab,
    setTab,
    day,
    setDay,
    view,
    setView,
    list,
    action,
    booking,
    setBooking,
    enrolling,
    setEnrolling,
    paying,
    pay,
    setPay,
    dot: (d: string) => dayDot(all.filter((x) => x.day === d), d < hub.now.day),
    reminded: (id: string) => reminders.includes(id),
    toggleReminder: (x: Remindable) => {
      if (ops && !x.remindItem) return;
      const on = !reminders.includes(x.id);
      flip(setReminders, x.id, ops ? () => ops.remind(x, on) : undefined);
    },
    isAdded: (id: string) => added.includes(id),
    toggleAdded: (x: Session) => {
      const on = !added.includes(x.id);
      flip(setAdded, x.id, ops ? () => ops.add(x, on) : undefined);
    },
    // A session set for later is joined from the schedule; the tutor's card stays free for help now.
    bookedWith: (t: Tutor) => all.find((x) => x.kind === 'tutor' && x.teacher === t.name && !x.payment && (x.scheduled ? action(x) === 'join' : action(x) !== 'ended')),
    join: (x: Session | HubLiveClass) => (ops ? ops.join(x) : router.push(`/learn/live-room?id=${x.id}`)),
    watch: (x: Session) => (ops ? ops.watch(x) : router.push('/learn/lesson')),
    joinCamp: (b: HubCampRow) => (ops ? ops.joinCamp(b) : router.push(`/learn/live-room?id=${b.id}`)),
    /** Books a rescue with the tutor that starts now and shows today's schedule. */
    book: async (t: Tutor) => {
      setPaying(true);
      try {
        const done = ops ? await ops.book(t, pay) : (bookHere(t), true);
        if (!done) return;
        setBooking(null);
        setDay(hub.now.day);
      } finally {
        setPaying(false);
      }
    },
    /** Enrols in a tutoring session a teacher scheduled and shows its day. */
    enrol: async (x: Session) => {
      if (!ops) return;
      setPaying(true);
      try {
        if (!(await ops.enrol(x, pay))) return;
        setEnrolling(null);
        setTab('all');
        setDay(x.day);
      } finally {
        setPaying(false);
      }
    },
    /** Opens the payment for a place not paid for yet. */
    payFor: (booking: number) => router.push(`/checkout?booking=${booking}`),
    today: () => setDay(hub.now.day),
    /** Every day's sessions on the month's calendar, from today. */
    wholeMonth: () => {
      setTab('all');
      setView('month');
      setDay(hub.now.day);
    },
    shift: (n: number) => setDay((d) => (view === 'week' ? addDays(d, 7 * n) : addMonths(d, n))),
  };
}

export type HubState = ReturnType<typeof useLiveHub>;
