/**
 * What the learner's Explore & Learn page reads in a real build: the catalogue for their curriculum, its stages and
 * the curricula they study (GET /api/v1/learner/catalogue/), their goals for today, their subject marks, their classes'
 * live sessions, Maple's open classes for the coming week and the home's live-class picture. Only the catalogue is
 * needed to draw the page; the rest adds to it when it loads. Its controls tick goals off, set reminders and open
 * open classes' rooms.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { Linking } from 'react-native';

import { useLearnerHome } from '@/features/learner/home/home-api';
import { useSubjectLibrary } from '@/features/learner/subjects/subjects-api';
import { api, API_URL } from '@/lib/api/client';
import { useJoinOpenClass, useOpenClasses, useSetReminder } from '@/lib/classes-hub/queries';
import { useLiveSessions } from '@/lib/lessons/queries';
import { mySubjects } from '@/lib/reports/marks';
import { useMySubjectMarks } from '@/lib/reports/queries';

import { type ExploreActions, type ExplorePage, exploreFromApi, localStamp } from './explore-data';

const STALE_MS = 60_000;
/** Open classes listed from today to this many days on. */
const OPEN_DAYS_AHEAD = 7;
const DAY_MS = 86_400_000;

export type ExploreState = { status: 'loading' } | { status: 'failed'; retry: () => void } | { status: 'ready'; page: ExplorePage };

const dayOf = (d: Date) => localStamp(d).slice(0, 10);

function useDayGoals(day: string) {
  return useQuery({
    queryKey: ['learner', 'day-goals', day],
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/learner/home/day-goals/', { params: { query: { day } } });
      if (error || !data) throw new Error('Could not load your goals for today.');
      return data.results;
    },
    staleTime: STALE_MS,
  });
}

export function useExplorePage(): ExploreState {
  const now = useMemo(() => new Date(), []);
  const today = dayOf(now);
  const catalogue = useQuery({
    queryKey: ['learner', 'catalogue'],
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/learner/catalogue/');
      if (error || !data) throw new Error('Could not load the catalogue.');
      return data;
    },
    staleTime: STALE_MS,
  });
  const marks = useMySubjectMarks();
  const sessions = useLiveSessions();
  const open = useOpenClasses(today, dayOf(new Date(now.getTime() + OPEN_DAYS_AHEAD * DAY_MS)));
  const goals = useDayGoals(today);
  const home = useLearnerHome();
  const library = useSubjectLibrary();

  const livePhoto = home.data?.photos.live ?? null;
  const page = useMemo(
    () =>
      catalogue.data
        ? exploreFromApi({
            catalogue: catalogue.data.results,
            curricula: catalogue.data.curricula,
            stages: catalogue.data.stages,
            myClass: catalogue.data.class,
            studied: library.data?.subjects ?? [],
            goals: goals.data ?? [],
            marks: mySubjects(marks.data ?? []),
            sessions: sessions.data ?? [],
            openClasses: open.data ?? [],
            livePhoto: livePhoto ? { uri: `${API_URL}${livePhoto}` } : null,
            now,
          })
        : null,
    [catalogue.data, goals.data, marks.data, sessions.data, open.data, library.data, livePhoto, now],
  );
  if (catalogue.isError) return { status: 'failed', retry: () => void catalogue.refetch() };
  if (!page) return { status: 'loading' };
  return { status: 'ready', page };
}

/** The page's controls against the API: ticking today's goals, reminders and open classes' rooms. */
export function useExploreActions(): ExploreActions {
  const client = useQueryClient();
  const reminder = useSetReminder();
  const joinOpen = useJoinOpenClass();
  const tick = useMutation({
    mutationFn: async ({ id, done }: { id: number; done: boolean }) => {
      const { error } = await api.PUT('/api/v1/learner/home/day-goals/{id}/', { params: { path: { id } }, body: { done } });
      if (error) throw new Error('Could not save that goal.');
    },
    onSuccess: () => void client.invalidateQueries({ queryKey: ['learner', 'day-goals'] }),
  });
  return {
    tick: (id, done) => tick.mutateAsync({ id: Number(id), done }),
    remind: (s) => {
      const item = s.openClassId !== undefined ? `open:${s.openClassId}` : `live:${s.sessionId ?? s.id}`;
      return reminder.mutateAsync({ item, on: true });
    },
    joinOpen: async (id) => {
      const link = await joinOpen.mutateAsync(id);
      await Linking.openURL(link);
    },
  };
}
