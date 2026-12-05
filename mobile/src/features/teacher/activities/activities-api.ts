/**
 * The Activities of Integration a teacher (or a platform admin, for Maple's own) writes and assesses
 * (/api/v1/activities/…, docs/curriculum-cbc.md §9, part 5a). Saving or archiving an activity refreshes the
 * teacher's list; assessing work refreshes what is waiting in Marking.
 */
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';

import type { ActivityInput, StaffActivity } from './activity-form';
import type { AssessmentInput } from './assessment';

type ApiError = components['schemas']['Error'] | undefined;
export type StaffActivitySummary = components['schemas']['ActivitySummary'];
export type WaitingAttempt = components['schemas']['WaitingActivityAttempt'];
export type StaffAttempt = components['schemas']['StaffActivityAttempt'];
export type Outcome = components['schemas']['Competency'];

const KEY = ['teacher', 'activities'] as const;
const WAITING = [...KEY, 'waiting'] as const;

function fail(error: ApiError, fallback: string): never {
  throw new Error(error?.detail ?? fallback);
}

/**
 * The learning outcomes of the topics an activity integrates, in the topics' order. It shares the curriculum
 * review's cache for a topic's outcomes.
 */
export function useTopicOutcomes(topics: readonly number[]) {
  const results = useQueries({
    queries: topics.map((topic) => ({
      queryKey: ['curriculum', 'competencies', topic],
      staleTime: 5 * 60 * 1000,
      queryFn: async (): Promise<Outcome[]> => {
        const { data, error } = await api.GET('/api/v1/curriculum/topic-competencies/', { params: { query: { topic } } });
        if (error || !data) fail(error, 'Could not load the topic’s outcomes.');
        return data.results;
      },
    })),
  });
  return { outcomes: results.flatMap((r) => r.data ?? []), loading: results.some((r) => r.isPending), failed: results.find((r) => r.error)?.error ?? null };
}

/** The activities the signed-in teacher or admin writes. */
export function useStaffActivities() {
  return useQuery({
    queryKey: [...KEY, 'list'],
    queryFn: async (): Promise<StaffActivitySummary[]> => {
      const { data, error } = await api.GET('/api/v1/activities/');
      if (error || !data) fail(error, 'Could not load your activities.');
      return data.results;
    },
  });
}

export function useStaffActivity(id: number | null) {
  return useQuery({
    queryKey: [...KEY, 'one', id],
    enabled: id !== null,
    queryFn: async (): Promise<StaffActivity> => {
      const { data, error } = await api.GET('/api/v1/activities/{id}/', { params: { path: { id: id ?? 0 } } });
      if (error || !data) fail(error, 'Could not load this activity.');
      return data;
    },
  });
}

/** Writing a new activity, rewriting one, and archiving it. */
export function useActivityWriting() {
  const client = useQueryClient();
  const settle = (a: StaffActivity) => {
    client.setQueryData([...KEY, 'one', a.id], a);
    return client.invalidateQueries({ queryKey: [...KEY, 'list'] });
  };
  const save = useMutation({
    mutationFn: async ({ id, body }: { id: number | null; body: ActivityInput }): Promise<StaffActivity> => {
      const { data, error } =
        id === null ? await api.POST('/api/v1/activities/', { body }) : await api.PUT('/api/v1/activities/{id}/', { params: { path: { id } }, body });
      if (error || !data) fail(error, 'Could not save the activity.');
      return data;
    },
    onSuccess: settle,
  });
  const archive = useMutation({
    mutationFn: async (id: number): Promise<StaffActivity> => {
      const { data, error } = await api.POST('/api/v1/activities/{id}/archive/', { params: { path: { id } } });
      if (error || !data) fail(error, 'Could not archive the activity.');
      return data;
    },
    onSuccess: settle,
  });
  return { save, archive };
}

/** Handed-in work waiting for the signed-in teacher, oldest first. */
export function useWaitingActivityWork() {
  return useQuery({
    queryKey: WAITING,
    queryFn: async (): Promise<WaitingAttempt[]> => {
      const { data, error } = await api.GET('/api/v1/activities/attempts/');
      if (error || !data) fail(error, 'Could not load the work waiting for you.');
      return data.results;
    },
  });
}

export function useActivityWork(id: number | null) {
  return useQuery({
    queryKey: [...KEY, 'work', id],
    enabled: id !== null,
    queryFn: async (): Promise<StaffAttempt> => {
      const { data, error } = await api.GET('/api/v1/activities/attempts/{id}/', { params: { path: { id: id ?? 0 } } });
      if (error || !data) fail(error, 'Could not load this work.');
      return data;
    },
  });
}

export function useAssessActivityWork(id: number) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (body: AssessmentInput): Promise<StaffAttempt> => {
      const { data, error } = await api.POST('/api/v1/activities/attempts/{id}/assessment/', { params: { path: { id } }, body });
      if (error || !data) fail(error, 'Could not save the assessment.');
      return data;
    },
    onSuccess: (work) => {
      client.setQueryData([...KEY, 'work', id], work);
      return Promise.all([client.invalidateQueries({ queryKey: WAITING }), client.invalidateQueries({ queryKey: [...KEY, 'list'] })]);
    },
  });
}
