import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api/client';

import type { ApiOpenClass } from './hub-from-api';

function fail(error: { detail?: string } | undefined, fallback: string): never {
  throw new Error(error?.detail ?? fallback);
}

/** Maple's open live classes from one Kampala day to another (included). */
export function useOpenClasses(from: string, to: string) {
  return useQuery({
    queryKey: ['open-classes', from, to],
    queryFn: async (): Promise<ApiOpenClass[]> => {
      const { data, error } = await api.GET('/api/v1/open-classes/', { params: { query: { from, to } } });
      if (error || !data) fail(error, 'Could not load open classes.');
      return data.results;
    },
  });
}

/** Adds an open class to the learner's calendar, or takes it off. */
export function useSaveOpenClass() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, saved }: { id: number; saved: boolean }) => {
      const { error } = saved
        ? await api.PUT('/api/v1/open-classes/{id}/save/', { params: { path: { id } } })
        : await api.DELETE('/api/v1/open-classes/{id}/save/', { params: { path: { id } } });
      if (error) fail(error, saved ? 'Could not add it to your calendar.' : 'Could not take it off your calendar.');
    },
    onSuccess: () => void client.invalidateQueries({ queryKey: ['open-classes'] }),
  });
}

/** Opens an open class's room; returns its link. */
export function useJoinOpenClass() {
  return useMutation({
    mutationFn: async (id: number): Promise<string> => {
      const { data, error } = await api.POST('/api/v1/open-classes/{id}/join/', { params: { path: { id } } });
      if (error || !data) fail(error, 'Could not open the class.');
      return data.meeting_link;
    },
  });
}

/** The items the learner has reminders set for ("live:12"). */
export function useReminders() {
  return useQuery({
    queryKey: ['reminders'],
    queryFn: async (): Promise<string[]> => {
      const { data, error } = await api.GET('/api/v1/reminders/');
      if (error || !data) fail(error, 'Could not load your reminders.');
      return data.results.map((r) => r.item);
    },
  });
}

/** Sets a reminder 15 minutes before something on the schedule, or turns it off. */
export async function setReminder({ item, on }: { item: string; on: boolean }): Promise<void> {
  const { error } = on
    ? await api.POST('/api/v1/reminders/', { body: { item } })
    : await api.DELETE('/api/v1/reminders/', { params: { query: { item } } });
  if (error) fail(error, on ? 'Could not set the reminder.' : 'Could not turn the reminder off.');
}

export function useSetReminder() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: setReminder,
    onSuccess: () => void client.invalidateQueries({ queryKey: ['reminders'] }),
  });
}

/**
 * The learner's curriculum and class from their academic context, which names their timetable; null when they have
 * no curriculum yet, so the hub keeps its general title. A parent names the child chosen in the top bar.
 */
export function useMyCurriculum(learner?: number, enabled = true) {
  return useQuery({
    queryKey: ['academic-context', learner ?? 'me'],
    enabled,
    queryFn: async (): Promise<{ name: string; grade: string } | null> => {
      const { data } = await api.GET('/api/v1/academic-context/', { params: { query: { optional: true, ...(learner ? { learner } : {}) } } });
      if (!data) return null;
      return { name: data.academic_context.curriculum_name, grade: data.academic_context.grade_code };
    },
  });
}
