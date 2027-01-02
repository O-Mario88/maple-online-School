/** The learner's Personalized Learning Plan (/learn/plan) from the Go API, and saving it. */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';

import { api } from '@/lib/api/client';
import { useFreshInFront } from '@/lib/api/fresh-in-front';
import { latestSave } from '@/lib/api/latest-save';
import type { components } from '@/lib/api/schema';
import { schoolDay } from '@/lib/format/dates';
import { toast } from '@/lib/toast';

type LearnerPlan = components['schemas']['LearnerPlan'];
type Mine = components['schemas']['LearnerPlanMine'];

const PLAN_KEY = ['learner', 'plan'] as const;
const STUDY_KEY = ['learner', 'study-recommendations'] as const;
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

/** Teachers' study tasks in the order Maple's rules give them; the plan merges them by their stable ids. */
export function useStudyPlan(enabled = true) {
  // Doing one task changes what comes next, so the list is read again whenever its page is opened or come back to.
  return useFreshInFront(
    useQuery({
      queryKey: STUDY_KEY,
      queryFn: async () => {
        const { data, error } = await api.GET('/api/v1/learner/study-recommendations/');
        if (error || !data) throw new Error(problem(error, 'Could not load your teachers’ study tasks.'));
        return data;
      },
      enabled,
      staleTime: 0,
    }),
  );
}

/** The day as YYYY-MM-DD, so opening a task is told to the teacher at most once a day. */
const today = () => schoolDay(new Date());

/** Tells the teacher who set some study that the learner cannot open it, and what happens when they try. */
export async function reportStudyProblem(rec: number, why: string): Promise<void> {
  const { error } = await api.POST('/api/v1/learner/study-recommendations/{rec}/events/', {
    params: { path: { rec } },
    body: { event_id: `broken-${rec}-${Date.now()}`, kind: 'broken_link', note: why.trim() },
  });
  if (error) throw new Error(problem(error, 'Not sent. Check your connection and try again.'));
}

/** Tells the teacher the learner opened one of their study tasks (a "rec-" id); anything else is ignored. */
export function useStudyOpened(): (tipId: string) => void {
  return useCallback((tipId: string) => {
    const rec = Number(tipId.startsWith('rec-') ? tipId.slice(4) : Number.NaN);
    if (!Number.isInteger(rec) || rec <= 0) return;
    void api
      .POST('/api/v1/learner/study-recommendations/{rec}/events/', {
        params: { path: { rec } },
        body: { event_id: `opened-${rec}-${today()}`, kind: 'opened' },
      })
      .catch(() => undefined);
  }, []);
}
