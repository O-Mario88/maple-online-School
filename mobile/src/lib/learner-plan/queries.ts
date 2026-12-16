/** The learner's Personalized Learning Plan (/learn/plan) from the Go API, and saving it. */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { api } from '@/lib/api/client';
import { latestSave } from '@/lib/api/latest-save';
import type { components } from '@/lib/api/schema';
import { toast } from '@/lib/toast';

type LearnerPlan = components['schemas']['LearnerPlan'];
type Mine = components['schemas']['LearnerPlanMine'];

const PLAN_KEY = ['learner', 'plan'] as const;
const STALE_MS = 60_000;
const SAVE_FAILED = 'Couldn’t save your plan. Check your connection and try again.';

const problem = (error: unknown, fallback: string) => (error as { detail?: string } | undefined)?.detail ?? fallback;

export function useLearnerPlan(enabled = true) {
  return useQuery({
    queryKey: PLAN_KEY,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/learner/plan/');
      if (error || !data) throw new Error(problem(error, 'Could not load your learning plan.'));
      return data;
    },
    enabled,
    staleTime: STALE_MS,
  });
}

/** Saves the learner's whole plan after each change, newest last; a failed save says so. */
export function useSaveLearnerPlan(): (mine: Mine) => void {
  const client = useQueryClient();
  return useMemo(
    () =>
      latestSave(
        async (body: Mine) => {
          const { data, error } = await api.PUT('/api/v1/learner/plan/mine/', { body });
          if (error || !data) throw new Error(problem(error, SAVE_FAILED));
          client.setQueryData<LearnerPlan>(PLAN_KEY, (old) => (old ? { ...old, mine: data } : old));
        },
        (e) => toast(e instanceof Error ? e.message : SAVE_FAILED),
      ),
    [client],
  );
}
