/**
 * The designed Live Classes & Tutoring hub on the API, for learners: their school's live classes,
 * their bootcamps' sessions, tutors free now, their rescues and wallet. Joining opens the meeting
 * room (a bootcamp session through the API, so it counts as attending) and replays open the video.
 */
import { useQuery } from '@tanstack/react-query';
import { type Href, router } from 'expo-router';
import { useMemo, useRef } from 'react';
import { Linking } from 'react-native';

import type { HubOps } from '@/features/learner/live/useLiveHub';
import { useChosenChildLearner } from '@/features/parent/frame-api';
import { api, API_URL } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { collectPages } from '@/lib/api/pages';
import { newIdempotencyKey } from '@/lib/api/use-submit';
import { useBootcamps, useBootcampSessions, useJoinBootcampSession } from '@/lib/bootcamps/queries';
import { schoolDay } from '@/lib/format/dates';
import { addDays, clock12, dayParts, sessionAction } from '@/lib/live-hub';
import type { LiveSession } from '@/lib/lessons/live';
import { useJoinLiveSession } from '@/lib/lessons/queries';
import { useOptionalPortal } from '@/lib/portal-context';
import { toast } from '@/lib/toast';
import type { ApiStudyCredits } from '@/lib/study-credits/queries';
import { useBookRescue, useBookTime, useOpenTutoring, useRescueBookings, useTutors } from '@/lib/tutoring/queries';

import type { ClassesHub, HubCampRow, HubLiveClass, HubSession } from './hub';
import { hubFromApi, type HubThumbs } from './hub-from-api';
import { useJoinOpenClass, useMyCurriculum, useOpenClasses, useReminders, useSaveOpenClass, useSetReminder } from './queries';

const HERO = require('@/assets/images/classes-hero.png') as number;
const THUMBS: HubThumbs = {
  math: require('@/assets/images/classes-thumb-math.png') as number,
  english: require('@/assets/images/classes-thumb-english.png') as number,
  science: require('@/assets/images/classes-thumb-science.png') as number,
  general: require('@/assets/images/classes-thumb-general.png') as number,
};
/** The bootcamp sessions loaded around today: a month back and a month ahead. */
const RANGE_DAYS = 30;

/** Every live class the learner can see (the list comes a page at a time, oldest first). */
/** The wallet the hub pays from: the learner's or parent's Study Credits, or none for a teacher (the API refuses them). */
function useHubCredits() {
  return useQuery({
    queryKey: ['study-credits', 'hub'],
    queryFn: async (): Promise<ApiStudyCredits | null> => {
      const { data, error, response } = await api.GET('/api/v1/study-credits/');
      if (response.status === 403) return null;
      if (error || !data) throw new Error(error?.detail ?? 'Could not load your Study Credits.');
      return data;
    },
  });
}

function useAllLiveSessions() {
  return useQuery({
    queryKey: ['live-sessions', 'all'],
    queryFn: () =>
      collectPages<LiveSession>(async (page) => {
        const { data, error } = await api.GET('/api/v1/live-sessions/live-session/', { params: { query: { page } } });
        if (error || !data) throw new Error((error as { detail?: string } | undefined)?.detail ?? 'Could not load live classes.');
        return data;
      }),
  });
}

async function open(href: string) {
  try {
    await Linking.openURL(href);
  } catch {
    toast('Could not open this on this device.');
  }
}

function useHubOps(hub: ClassesHub | null): HubOps {
  const learner = useOptionalPortal() === 'learner';
  const joinCampSession = useJoinBootcampSession();
  const joinOpenClass = useJoinOpenClass();
  const joinLive = useJoinLiveSession();
  const saveOpenClass = useSaveOpenClass();
  const setReminder = useSetReminder();
  const bookRescue = useBookRescue();
  const bookTime = useBookTime();
  // One key per tutor or session until that booking goes through, so a second tap can't book twice.
  const keys = useRef(new Map<string, string>());
  const joinSession = async (x: HubSession | HubLiveClass) => {
    const through =
      'sessionId' in x && x.sessionId != null
        ? () => joinCampSession.mutateAsync(x.sessionId as number)
        : x.openId != null
          ? () => joinOpenClass.mutateAsync(x.openId as number)
          : x.liveId != null
            ? () => joinLive.mutateAsync(x.liveId as number)
            : null;
    if (through) {
      try {
        await open(await through());
      } catch (e) {
        toast((e as Error).message);
      }
      return;
    }
    if (x.link) await open(x.link);
    else toast('The room for this session isn’t set yet.');
  };
  return {
    join: (x) => void joinSession(x),
    watch: (x) => {
      // A learner's recording plays on its lesson's page; a parent, who has no such page, opens the recording itself.
      if (x.recordedLesson && learner) router.push(`/learn/lesson?id=${x.recordedLesson}` as Href);
      else if (x.replayUrl) void open(x.replayUrl);
      else toast('The recording isn’t up yet.');
    },
    joinCamp: (b: HubCampRow) => {
      const mine = (hub?.sessions ?? []).filter((x) => x.campId === b.id);
      const now = hub?.now ?? { day: '', time: '' };
      const live = mine.find((x) => sessionAction(x, now) === 'join');
      if (live) return void joinSession(live);
      const next = mine.find((x) => sessionAction(x, now) !== 'ended');
      toast(next ? `The next session is ${next.day === now.day ? 'today' : dayParts(next.day).long} at ${clock12(next.start)}.` : 'This bootcamp has no more sessions.');
    },
    remind: async (x, on) => {
      if (!x.remindItem) return false;
      try {
        await setReminder.mutateAsync({ item: x.remindItem, on });
        if (on) toast('Reminder set: we’ll notify you 15 minutes before it starts.');
        return true;
      } catch (e) {
        toast((e as Error).message);
        return false;
      }
    },
    add: async (x, on) => {
      if (x.openId == null) return false;
      try {
        await saveOpenClass.mutateAsync({ id: x.openId, saved: on });
        return true;
      } catch (e) {
        toast((e as Error).message);
        return false;
      }
    },
    book: async (t, pay) => {
      const key = keys.current.get(t.id) ?? newIdempotencyKey();
      keys.current.set(t.id, key);
      try {
        const b = await bookRescue.mutateAsync({ tutor: Number(t.id), key, pay });
        keys.current.delete(t.id);
        if (b.status === 'awaiting_payment') toast(`Approve the payment of UGX ${b.price_minor.toLocaleString('en-US')} on your phone. Your session starts as soon as it goes through.`);
        return true;
      } catch (e) {
        toast((e as Error).message);
        return false;
      }
    },
    enrol: async (x, pay) => {
      if (!x.offer) return false;
      const { tutor, mode, startsAt } = x.offer;
      const key = keys.current.get(x.id) ?? newIdempotencyKey();
      keys.current.set(x.id, key);
      try {
        const b = await bookTime.mutateAsync({ tutor, mode, at: startsAt, key, ...pay });
        keys.current.delete(x.id);
        if (b.status === 'awaiting_payment') toast(`Approve the payment of UGX ${b.price_minor.toLocaleString('en-US')} on your phone. Your place is booked as soon as it goes through.`);
        return true;
      } catch (e) {
        toast((e as Error).message);
        return false;
      }
    },
  };
}

export function useLiveClassesHub(): { pending: boolean; error: Error | null; hub: ClassesHub | null; ops: HubOps } {
  const today = schoolDay(new Date());
  const live = useAllLiveSessions();
  const campSessions = useBootcampSessions(addDays(today, -RANGE_DAYS), addDays(today, RANGE_DAYS));
  const camps = useBootcamps();
  const tutors = useTutors();
  const bookings = useRescueBookings();
  const credits = useHubCredits();
  const openClasses = useOpenClasses(addDays(today, -RANGE_DAYS), addDays(today, RANGE_DAYS));
  const me = useMe();
  const openTutoring = useOpenTutoring(me.data?.role === 'student');
  const reminders = useReminders();
  // The title names the learner's timetable; without the context the hub still opens, with its general title.
  // A parent's hub names the timetable of the child chosen in the top bar.
  const child = useChosenChildLearner();
  const curriculum = useMyCurriculum(child.learner, !child.waiting);
  const queries = [live, campSessions, camps, tutors, bookings, credits, openClasses, openTutoring, reminders];
  const hub = useMemo(
    () =>
      live.data && campSessions.data && camps.data && tutors.data && bookings.data && credits.data !== undefined && openClasses.data && openTutoring.data && reminders.data
        ? hubFromApi({
            now: new Date(),
            apiBase: API_URL,
            hero: HERO,
            thumbs: THUMBS,
            live: live.data,
            campSessions: campSessions.data,
            camps: camps.data,
            tutors: tutors.data,
            bookings: bookings.data,
            credits: credits.data,
            openClasses: openClasses.data,
            openTutoring: openTutoring.data,
            reminders: reminders.data,
            curriculum: curriculum.data ?? null,
          })
        : null,
    [live.data, campSessions.data, camps.data, tutors.data, bookings.data, credits.data, openClasses.data, openTutoring.data, reminders.data, curriculum.data],
  );
  const ops = useHubOps(hub);
  return { pending: queries.some((q) => q.isPending), error: queries.find((q) => q.error)?.error ?? null, hub, ops };
}
