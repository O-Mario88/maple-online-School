/**
 * What the learner's home (/) reads that no other endpoint gives: GET /api/v1/learner/home/ (their term
 * target, streak, book in progress, recorded lessons and the home's pictures), and the term target they
 * set from the goal card (PUT /api/v1/learner/home/goal/).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api/client';

const STALE_MS = 60_000;
const HOME_KEY = ['learner', 'home'] as const;

const problem = (error: unknown, fallback: string) => (error as { detail?: string } | undefined)?.detail ?? fallback;

export function useLearnerHome() {
  return useQuery({
    queryKey: HOME_KEY,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/learner/home/');
      if (error || !data) throw new Error(problem(error, 'Could not load your home.'));
      return data;
    },
    staleTime: STALE_MS,
  });
}

/** Saves the term average the learner aims for (50 to 100), then reloads the home. */
export function useSetTermTarget() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (target: number) => {
      const { data, error } = await api.PUT('/api/v1/learner/home/goal/', { body: { target } });
      if (error || !data) throw new Error(problem(error, 'Could not save your target. Please try again.'));
      return data;
    },
    onSuccess: () => client.invalidateQueries({ queryKey: HOME_KEY }),
  });
}
