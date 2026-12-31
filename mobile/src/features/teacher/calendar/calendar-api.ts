/**
 * API hooks for the Teacher Zero-Collision Calendar (/teach/calendar):
 * - GET /api/v1/teacher/calendar/?week=YYYY-MM-DD
 * - PUT /api/v1/teacher/calendar/settings/
 * - POST /api/v1/teacher/calendar/events/
 * - DELETE /api/v1/teacher/calendar/events/{id}/
 * - POST /api/v1/live-sessions/live-session/plan/ and PATCH .../{id}/ (a class's live class: plan, move, cancel)
 * - GET /api/v1/tutoring/sessions/learners/ and POST /api/v1/tutoring/sessions/ (tutoring sessions)
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import type { components, paths } from '@/lib/api/schema';
import { useIntentKey } from '@/lib/api/use-submit';
import { TEACHER_HOME_KEY } from '@/features/teacher/home/home-api';

const STALE_MS = 30_000;
export const TEACHER_CALENDAR_KEY = ['teacher', 'calendar'] as const;

/** The server's refusal with its code, so a form can offer to go ahead anyway. */
const refusal = (error: unknown, fallback: string) => Object.assign(new Error(problem(error, fallback)), { code: (error as { code?: string } | undefined)?.code });

const problem = (error: unknown, fallback: string) => (error as { detail?: string } | undefined)?.detail ?? fallback;

export function useTeacherCalendarApi(weekISO?: string) {
  return useQuery({
    queryKey: [...TEACHER_CALENDAR_KEY, weekISO ?? 'current'],
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/teacher/calendar/', {
        params: weekISO ? { query: { week: weekISO } } : undefined,
      });
      if (error || !data) throw new Error(problem(error, 'Could not load your calendar.'));
      return data;
    },
    staleTime: STALE_MS,
  });
}

export function useSaveCalendarSettings() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (body: components['schemas']['TeacherCalendarSettings']) => {
      const { data, error } = await api.PUT('/api/v1/teacher/calendar/settings/', { body });
      if (error || !data) throw new Error(problem(error, 'Could not save calendar settings.'));
      return data;
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: TEACHER_CALENDAR_KEY });
      void client.invalidateQueries({ queryKey: TEACHER_HOME_KEY });
    },
  });
}

export function useCreateCalendarEvent() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (body: components['schemas']['NewTeacherCalendarEvent']) => {
      const { data, error } = await api.POST('/api/v1/teacher/calendar/events/', { body });
      if (error || !data) throw new Error(problem(error, 'Could not schedule that event.'));
      return data;
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: TEACHER_CALENDAR_KEY });
      void client.invalidateQueries({ queryKey: TEACHER_HOME_KEY });
    },
  });
}

export function useDeleteCalendarEvent() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const { error } = await api.DELETE('/api/v1/teacher/calendar/events/{id}/', {
        params: { path: { id } },
      });
      if (error) throw new Error(problem(error, 'Could not remove that event.'));
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: TEACHER_CALENDAR_KEY });
      void client.invalidateQueries({ queryKey: TEACHER_HOME_KEY });
    },
  });
}

/** The teacher's learners, to add to a tutoring session. */
export function useTutoringLearners(enabled: boolean) {
  return useQuery({
    queryKey: ['tutoring', 'sessions', 'learners'],
    enabled,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/tutoring/sessions/learners/');
      if (error || !data) throw new Error(problem(error, 'Could not load your learners.'));
      return data.results;
    },
    staleTime: STALE_MS,
  });
}

/** Creates a tutoring session; the learners added are invited to pay for their place. */
export function useCreateTutoringSession() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (body: NonNullable<paths['/api/v1/tutoring/sessions/']['post']['requestBody']>['content']['application/json']) => {
      const { data, error } = await api.POST('/api/v1/tutoring/sessions/', { body });
      if (error || !data) throw new Error(problem(error, 'Could not create that tutoring session.'));
      return data;
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: TEACHER_CALENDAR_KEY });
      void client.invalidateQueries({ queryKey: TEACHER_HOME_KEY });
      void client.invalidateQueries({ queryKey: ['storefront'] });
    },
  });
}

/** Everywhere a live class shows: the calendar, the teacher's home and the lists of live classes. */
function useLiveClassChanged() {
  const client = useQueryClient();
  return () => {
    for (const queryKey of [TEACHER_CALENDAR_KEY, TEACHER_HOME_KEY, ['live-sessions'], ['lessons']]) void client.invalidateQueries({ queryKey });
  };
}

type ClassPlanBody = NonNullable<paths['/api/v1/live-sessions/live-session/plan/']['post']['requestBody']>['content']['application/json'];

/** Plans a live class for one of the teacher's classes; its learners are told. */
export function usePlanLiveClass() {
  const intent = useIntentKey();
  return useMutation({
    mutationFn: async (body: ClassPlanBody) => {
      const { data, error } = await api.POST('/api/v1/live-sessions/live-session/plan/', { body, params: { header: { 'Idempotency-Key': intent.keyFor(body) } } });
      if (error || !data) throw refusal(error, 'Could not plan that class.');
      intent.sent();
      return data;
    },
    onSuccess: useLiveClassChanged(),
  });
}

/** Moves or cancels a live class that is still to come. */
export function useChangeLiveClass() {
  return useMutation({
    mutationFn: async ({ session, ...body }: { session: number } & components['schemas']['LiveSessionInput']) => {
      const { data, error } = await api.PATCH('/api/v1/live-sessions/live-session/{id}/', { params: { path: { id: session } }, body });
      if (error || !data) throw refusal(error, 'Could not change that class.');
      return data;
    },
    onSuccess: useLiveClassChanged(),
  });
}
