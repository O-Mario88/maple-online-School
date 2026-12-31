/**
 * API hooks for the Teacher Mastery Heatmap & 1-Click Intervention Centre (/teach/learners):
 * - GET /api/v1/teacher/learners/?cohort={id}
 * - POST /api/v1/teacher/learners/cohorts/
 * - POST /api/v1/teacher/learners/interventions/
 * - PUT /api/v1/teacher/learners/scores/
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { useIntentKey } from '@/lib/api/use-submit';
import type { components } from '@/lib/api/schema';
import { TEACHER_HOME_KEY } from '@/features/teacher/home/home-api';

const STALE_MS = 30_000;
export const TEACHER_LEARNERS_KEY = ['teacher', 'learners'] as const;

const problem = (error: unknown, fallback: string) => (error as { detail?: string } | undefined)?.detail ?? fallback;

export function useTeacherLearnersApi(cohortId?: number) {
  return useQuery({
    queryKey: [...TEACHER_LEARNERS_KEY, cohortId ?? 'default'],
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/teacher/learners/', {
        params: cohortId ? { query: { cohort: cohortId } } : undefined,
      });
      if (error || !data) throw new Error(problem(error, 'Could not load learner mastery data.'));
      return data;
    },
    staleTime: STALE_MS,
  });
}

export function useCreateCohort() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (body: components['schemas']['NewTeacherCohort']) => {
      const { data, error } = await api.POST('/api/v1/teacher/learners/cohorts/', { body });
      if (error || !data) throw new Error(problem(error, 'Could not create that class cohort.'));
      return data;
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: TEACHER_LEARNERS_KEY });
    },
  });
}

export function useCreateInterventions() {
  const intent = useIntentKey();
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (body: components['schemas']['NewTeacherLearnerInterventions']) => {
      const { data, error } = await api.POST('/api/v1/teacher/learners/interventions/', {
        body,
        headers: { 'Idempotency-Key': intent.keyFor(body) },
      });
      if (error || !data) throw new Error(problem(error, 'Could not record that intervention.'));
      intent.sent();
      return data;
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: TEACHER_LEARNERS_KEY });
      void client.invalidateQueries({ queryKey: TEACHER_HOME_KEY });
    },
  });
}

export function useUpsertMasteryScore() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (body: components['schemas']['UpsertTeacherMasteryScore']) => {
      const { data, error } = await api.PUT('/api/v1/teacher/learners/scores/', { body });
      if (error || !data) throw new Error(problem(error, 'Could not update that mastery score.'));
      return data;
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: TEACHER_LEARNERS_KEY });
    },
  });
}
