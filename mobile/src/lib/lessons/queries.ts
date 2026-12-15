import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Linking } from 'react-native';

import { api } from '@/lib/api/client';
import { useSubmit } from '@/lib/api/use-submit';
import { toast } from '@/lib/toast';
import type { components } from '@/lib/api/schema';

import type { Lesson } from './lessons';
import type { LiveSession } from './live';

type LessonInput = components['schemas']['LessonInput'];

const NOT_FOUND = 404;

function fail(error: { detail?: string } | undefined, fallback: string): never {
  throw new Error(error?.detail ?? fallback);
}

/** Lessons the person can see (the first page, earliest first). */
export function useLessons() {
  return useQuery({
    queryKey: ['lessons'],
    queryFn: async (): Promise<Lesson[]> => {
      const { data, error } = await api.GET('/api/v1/lessons/lesson/');
      if (error || !data) fail(error, 'Could not load lessons.');
      return data.results;
    },
  });
}

export function usePlanLesson() {
  const client = useQueryClient();
  return useSubmit(
    async (body: LessonInput, key): Promise<Lesson> => {
      const { data, error } = await api.POST('/api/v1/lessons/lesson/', { params: { header: { 'Idempotency-Key': key } }, body });
      if (error || !data) fail(error, 'Could not plan the lesson.');
      return data;
    },
    () => client.invalidateQueries({ queryKey: ['lessons'] }),
  );
}

export function usePublishLesson() {
  const client = useQueryClient();
  return useSubmit(
    async (id: number): Promise<Lesson> => {
      const { data, error } = await api.PATCH('/api/v1/lessons/lesson/{id}/', {
        params: { path: { id } },
        body: { access_mode: 'published' },
      });
      if (error || !data) fail(error, 'Could not publish the lesson.');
      return data;
    },
    () => client.invalidateQueries({ queryKey: ['lessons'] }),
  );
}

type LiveSessionInput = components['schemas']['LiveSessionInput'];

/** Live sessions for lessons the person can see. */
export function useLiveSessions() {
  return useQuery({
    queryKey: ['live-sessions'],
    queryFn: async (): Promise<LiveSession[]> => {
      const { data, error } = await api.GET('/api/v1/live-sessions/live-session/');
      if (error || !data) fail(error, 'Could not load live sessions.');
      return data.results;
    },
  });
}

/** One live session the person can see (GET /api/v1/live-sessions/live-session/{id}/); null when there's no such session for them. */
export function useLiveSession(id: number | null) {
  return useQuery({
    queryKey: ['live-sessions', id],
    enabled: id !== null,
    queryFn: async (): Promise<LiveSession | null> => {
      const { data, error, response } = await api.GET('/api/v1/live-sessions/live-session/{id}/', { params: { path: { id: id as number } } });
      if (response.status === NOT_FOUND) return null;
      if (error || !data) fail(error, 'Could not load the class.');
      return data;
    },
  });
}

/**
 * Joins a live session: the API gives the room link to an enrolled learner or the class's staff from
 * 15 minutes before the start until it ends, and logs it (T-03). Lists never carry the link.
 */
export function useJoinLiveSession() {
  return useMutation({
    mutationFn: async (id: number): Promise<string> => {
      const { data, error } = await api.POST('/api/v1/live-sessions/live-session/{id}/join/', { params: { path: { id } } });
      if (error || !data) fail(error, 'Could not open the class.');
      return data.meeting_link;
    },
  });
}

/** Joins a live session and opens its room; says why when it can't (not open yet, ended, no link). */
export function useOpenLiveRoom() {
  const join = useJoinLiveSession();
  return {
    busy: join.isPending,
    open: async (id: number) => {
      try {
        await Linking.openURL(await join.mutateAsync(id));
      } catch (e) {
        toast(e instanceof Error ? e.message : 'Could not open the class.');
      }
    },
  };
}

/** Staff attach a Meet or Zoom link to a lesson. */
export function useAddLiveSession() {
  const client = useQueryClient();
  return useSubmit(
    async (body: LiveSessionInput, key): Promise<LiveSession> => {
      const { data, error } = await api.POST('/api/v1/live-sessions/live-session/', { params: { header: { 'Idempotency-Key': key } }, body });
      if (error || !data) fail(error, 'Could not add the live session.');
      return data;
    },
    () => client.invalidateQueries({ queryKey: ['live-sessions'] }),
  );
}

/**
 * Has Maple make a live session's Microsoft Teams meeting (it becomes the session's room link and is recorded). Until
 * Maple is connected to Teams the API says so, and the toast tells the teacher to paste a Teams link instead.
 */
export function useMakeTeamsMeeting() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (sessionId: number): Promise<LiveSession> => {
      const { data, error } = await api.POST('/api/v1/live-sessions/live-session/{id}/teams-meeting/', { params: { path: { id: sessionId } } });
      if (!data) fail(error as { detail?: string } | undefined, "Microsoft Teams didn't make the meeting. Try again.");
      return data;
    },
    onSuccess: () => {
      toast('Teams meeting made. Learners join it from Maple, and the class is recorded.');
      void client.invalidateQueries({ queryKey: ['live-sessions'] });
      void client.invalidateQueries({ queryKey: ['teacher', 'home'] });
    },
    onError: (e: Error) => toast(e.message),
  });
}

/** Live-class attendance totals by day, week or month, for the viewer's classes (a teacher) or school (a leader). */
export function useLiveAttendanceSummary(period: 'day' | 'week' | 'month', enabled = true) {
  return useQuery({
    queryKey: ['live-sessions', 'attendance-summary', period],
    enabled,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/live-sessions/live-session/attendance-summary/', { params: { query: { period } } });
      if (error || !data) fail(error as { detail?: string } | undefined, 'Could not load live-class attendance.');
      return data;
    },
  });
}
