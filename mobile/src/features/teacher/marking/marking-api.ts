/**
 * The marking workspace's calls to the Go API: the class's submissions for one activity, one learner's work, and
 * the teacher's marks on it. Each write answers with the work as it then reads, which replaces what was read, and
 * the queue is read again where a write can move a learner's standing.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';

import type { ApiAttempt, ApiQueue } from './marking-live';

type ApiError = components['schemas']['Error'] | undefined;
type AssessmentBody = components['schemas']['ActivityAssessmentInput'];
type CorrectionBody = components['schemas']['ActivityCorrectionInput'];
type LineMarkBody = components['schemas']['ActivityLineMarkInput'];
type LineCommentBody = components['schemas']['ActivityLineCommentInput'];

const KEY = ['teacher', 'activities'] as const;
export const queueKey = (activity: number) => [...KEY, 'queue', activity] as const;
/** The same key the earlier marking screen reads a piece of work under, so both see one copy. */
export const workKey = (attempt: number | null) => [...KEY, 'work', attempt] as const;

function fail(error: ApiError, fallback: string): never {
  throw new Error(error?.detail ?? fallback);
}

export function useClassQueue(activity: number) {
  return useQuery({
    queryKey: queueKey(activity),
    queryFn: async (): Promise<ApiQueue> => {
      const { data, error } = await api.GET('/api/v1/activities/{id}/submissions/', { params: { path: { id: activity } } });
      if (error || !data) fail(error, 'Could not load this activity’s submissions.');
      return data;
    },
  });
}

export function useLearnerWork(attempt: number | null) {
  return useQuery({
    queryKey: workKey(attempt),
    enabled: attempt !== null,
    queryFn: async (): Promise<ApiAttempt> => {
      const { data, error } = await api.GET('/api/v1/activities/attempts/{id}/', { params: { path: { id: attempt ?? 0 } } });
      if (error || !data) fail(error, 'Could not load this work.');
      return data;
    },
  });
}

/** The teacher's writes on a class's work for one activity. */
export function useMarkingWrites(activity: number) {
  const client = useQueryClient();
  const keep = (work: ApiAttempt) => client.setQueryData(workKey(work.id), work);
  /** A write that can move where a learner stands: the queue and the lists of waiting work are read again. */
  const moved = (work: ApiAttempt) => {
    keep(work);
    return Promise.all([client.invalidateQueries({ queryKey: queueKey(activity) }), client.invalidateQueries({ queryKey: [...KEY, 'waiting'] }), client.invalidateQueries({ queryKey: [...KEY, 'list'] })]);
  };
  const assess = useMutation({
    mutationFn: async ({ attempt, body }: { attempt: number; body: AssessmentBody }): Promise<ApiAttempt> => {
      const { data, error } = await api.POST('/api/v1/activities/attempts/{id}/assessment/', { params: { path: { id: attempt } }, body });
      if (error || !data) fail(error, 'Could not save the assessment.');
      return data;
    },
    onSuccess: moved,
  });
  const correct = useMutation({
    mutationFn: async ({ attempt, body }: { attempt: number; body: CorrectionBody }): Promise<ApiAttempt> => {
      const { data, error } = await api.POST('/api/v1/activities/attempts/{id}/assessment/correction/', { params: { path: { id: attempt } }, body });
      if (error || !data) fail(error, 'Could not save the correction.');
      return data;
    },
    onSuccess: moved,
  });
  const markLine = useMutation({
    mutationFn: async ({ attempt, body }: { attempt: number; body: LineMarkBody }): Promise<ApiAttempt> => {
      const { data, error } = await api.PUT('/api/v1/activities/attempts/{id}/working/', { params: { path: { id: attempt } }, body });
      if (error || !data) fail(error, 'Could not mark that line.');
      return data;
    },
    onSuccess: keep,
  });
  const commentLine = useMutation({
    mutationFn: async ({ attempt, body }: { attempt: number; body: LineCommentBody }): Promise<ApiAttempt> => {
      const { data, error } = await api.POST('/api/v1/activities/attempts/{id}/working/comments/', { params: { path: { id: attempt } }, body });
      if (error || !data) fail(error, 'Could not add the comment.');
      return data;
    },
    onSuccess: keep,
  });
  const cancelFollowUp = useMutation({
    mutationFn: async ({ followUp, reason }: { followUp: number; reason: string }): Promise<ApiAttempt> => {
      const { data, error } = await api.POST('/api/v1/activities/follow-ups/{id}/cancel/', { params: { path: { id: followUp } }, body: { reason } });
      if (error || !data) fail(error, 'Could not cancel the follow-up.');
      return data;
    },
    onSuccess: moved,
  });
  return { assess, correct, markLine, commentLine, cancelFollowUp };
}
