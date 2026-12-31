/**
 * The marking workspace's calls to the Go API: the class's submissions for one activity, one learner's work, and
 * the teacher's marks on it. Each write answers with the work as it then reads, which replaces what was read, and
 * the queue is read again where a write can move a learner's standing.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';

import type { ApiAttempt, ApiIndependence, ApiPlanView, ApiQueue, DecisionCode, PlanBody } from './marking-live';
import { rereadEvery } from './suggestion';

type ApiError = components['schemas']['Error'] | undefined;
type AssessmentBody = components['schemas']['ActivityAssessmentInput'];
type CorrectionBody = components['schemas']['ActivityCorrectionInput'];
type Suggestion = components['schemas']['MarkingSuggestion'];
type LineMarkBody = components['schemas']['ActivityLineMarkInput'];
type LineCommentBody = components['schemas']['ActivityLineCommentInput'];

const KEY = ['teacher', 'activities'] as const;
export const queueKey = (activity: number) => [...KEY, 'queue', activity] as const;
/** The same key the earlier marking screen reads a piece of work under, so both see one copy. */
export const workKey = (attempt: number | null) => [...KEY, 'work', attempt] as const;

function fail(error: ApiError, fallback: string): never {
  throw new Error(error?.detail ?? fallback);
}

/** What fits the gap in a piece of assessed work, with the plan that stands. */
export const planKey = (attempt: number | null) => [...KEY, 'follow-up-plan', attempt] as const;
export const independenceKey = (attempt: number | null) => [...KEY, 'independence', attempt] as const;

/** The gap, what fits it and the plan that stands, for assessed work; `attempt` is null for any other work. */
export function useFollowUpPlan(attempt: number | null) {
  return useQuery({
    queryKey: planKey(attempt),
    enabled: attempt !== null,
    queryFn: async (): Promise<ApiPlanView> => {
      const { data, error } = await api.GET('/api/v1/activities/attempts/{id}/follow-up-plan/', { params: { path: { id: attempt ?? 0 } } });
      if (error || !data) fail(error, 'Could not load what fits this learner’s gap.');
      return data;
    },
  });
}

/**
 * What the analytics last worked out about the open work's learner, with the work it rests on. It is read beside
 * the work and never holds marking up: where it cannot be read the page simply shows no independence card.
 */
export function useIndependence(attempt: number | null) {
  return useQuery({
    queryKey: independenceKey(attempt),
    enabled: attempt !== null,
    queryFn: async (): Promise<ApiIndependence> => {
      const { data, error } = await api.GET('/api/v1/activities/attempts/{id}/independence/', { params: { path: { id: attempt ?? 0 } } });
      if (error || !data) fail(error, 'Could not load this learner’s independence measures.');
      return data;
    },
  });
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
    refetchInterval: (query) => rereadEvery([query.state.data?.suggestion]),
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
    return Promise.all([
      client.invalidateQueries({ queryKey: queueKey(activity) }),
      client.invalidateQueries({ queryKey: [...KEY, 'waiting'] }),
      client.invalidateQueries({ queryKey: [...KEY, 'list'] }),
      // The work behind the learner's independence changes with an assessment or a follow-up.
      client.invalidateQueries({ queryKey: independenceKey(work.id) }),
    ]);
  };
  const assess = useMutation({
    mutationFn: async ({ attempt, body }: { attempt: number; body: AssessmentBody }): Promise<ApiAttempt> => {
      const { data, error } = await api.POST('/api/v1/activities/attempts/{id}/assessment/', { params: { path: { id: attempt } }, body });
      if (error || !data) fail(error, 'Could not save the assessment.');
      return data;
    },
    onSuccess: moved,
  });
  /** Asks for a marking suggestion. It is not part of marking, so a refusal is kept quiet and the page goes on. */
  const suggest = useMutation({
    mutationFn: async (attempt: number): Promise<Suggestion | null> => {
      const { data } = await api.POST('/api/v1/activities/attempts/{id}/suggestion/', { params: { path: { id: attempt } } });
      return data ?? null;
    },
    onSuccess: (suggestion, attempt) => client.setQueryData<ApiAttempt>(workKey(attempt), (work) => (work && suggestion ? { ...work, suggestion } : work)),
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
  /** A write on the work's follow-up plan: what fits the gap and the plan that stands are read again. */
  const planned = (work: ApiAttempt) => Promise.all([moved(work), client.invalidateQueries({ queryKey: planKey(work.id) })]);
  const savePlan = useMutation({
    mutationFn: async ({ attempt, body }: { attempt: number; body: PlanBody }): Promise<{ attempt: number; view: ApiPlanView }> => {
      const { data, error } = await api.PUT('/api/v1/activities/attempts/{id}/follow-up-plan/', { params: { path: { id: attempt } }, body });
      if (error || !data) fail(error, 'Could not keep the draft.');
      return { attempt, view: data };
    },
    onSuccess: ({ attempt, view }) => client.setQueryData(planKey(attempt), view),
  });
  const schedulePlan = useMutation({
    mutationFn: async ({ attempt, body }: { attempt: number; body: PlanBody }): Promise<ApiAttempt> => {
      const { data, error } = await api.POST('/api/v1/activities/attempts/{id}/follow-up-plan/schedule/', { params: { path: { id: attempt } }, body });
      if (error || !data) fail(error, 'Could not schedule the follow-up.');
      return data;
    },
    onSuccess: planned,
  });
  const cancelPlan = useMutation({
    mutationFn: async ({ plan, reason, ref }: { plan: number; reason: string; ref?: string }): Promise<ApiAttempt> => {
      const { data, error } = await api.POST('/api/v1/activities/follow-up-plans/{id}/cancel/', { params: { path: { id: plan } }, body: ref === undefined ? { reason } : { reason, ref } });
      if (error || !data) fail(error, 'Could not cancel the follow-up.');
      return data;
    },
    onSuccess: planned,
  });
  const movePlanItem = useMutation({
    mutationFn: async ({ plan, ref, on }: { plan: number; ref: string; on: string }): Promise<ApiAttempt> => {
      const { data, error } = await api.POST('/api/v1/activities/follow-up-plans/{id}/reschedule/', { params: { path: { id: plan } }, body: { ref, on } });
      if (error || !data) fail(error, 'Could not move the follow-up.');
      return data;
    },
    onSuccess: keep,
  });
  const moveFollowUp = useMutation({
    mutationFn: async ({ followUp, on }: { followUp: number; on: string }): Promise<ApiAttempt> => {
      const { data, error } = await api.POST('/api/v1/activities/follow-ups/{id}/reschedule/', { params: { path: { id: followUp } }, body: { on } });
      if (error || !data) fail(error, 'Could not move the follow-up.');
      return data;
    },
    onSuccess: keep,
  });
  const decide = useMutation({
    mutationFn: async ({ followUp, decision }: { followUp: number; decision: DecisionCode }): Promise<ApiAttempt> => {
      const { data, error } = await api.POST('/api/v1/activities/follow-ups/{id}/decision/', { params: { path: { id: followUp } }, body: { decision } });
      if (error || !data) fail(error, 'Could not record the decision.');
      return data;
    },
    onSuccess: keep,
  });
  return { assess, suggest, correct, markLine, commentLine, cancelFollowUp, savePlan, schedulePlan, cancelPlan, movePlanItem, moveFollowUp, decide };
}
