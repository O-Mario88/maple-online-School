/**
 * API hooks for the Teacher Zero-Collision Calendar (/teach/calendar):
 * - GET /api/v1/teacher/calendar/?week=YYYY-MM-DD
 * - PUT /api/v1/teacher/calendar/settings/
 * - POST /api/v1/teacher/calendar/events/
 * - DELETE /api/v1/teacher/calendar/events/{id}/
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import { TEACHER_HOME_KEY } from '@/features/teacher/home/home-api';

const STALE_MS = 30_000;
export const TEACHER_CALENDAR_KEY = ['teacher', 'calendar'] as const;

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
