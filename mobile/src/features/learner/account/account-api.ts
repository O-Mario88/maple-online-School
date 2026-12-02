/**
 * The learner's account (GET /api/v1/learner/account/) and saving what they set themselves
 * (PUT, the name and their daily goal and study time). Their class and subjects save as their set-up.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import { useSubmit } from '@/lib/api/use-submit';

type Changes = components['schemas']['LearnerAccountChanges'];

const ACCOUNT_KEY = ['learner', 'account'] as const;
const STALE_MS = 60_000;

const problem = (error: unknown, fallback: string) => (error as { detail?: string } | undefined)?.detail ?? fallback;

export function useLearnerAccount() {
  return useQuery({
    queryKey: ACCOUNT_KEY,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/learner/account/');
      if (error || !data) throw new Error(problem(error, 'Could not load your account.'));
      return data;
    },
    staleTime: STALE_MS,
  });
}

/** Saves once per press (a PUT needs no Idempotency-Key); the name shows everywhere straight away. */
export function useSaveAccount() {
  const client = useQueryClient();
  return useSubmit(
    async (body: Changes) => {
      const { data, error } = await api.PUT('/api/v1/learner/account/', { body });
      if (error || !data) throw new Error(problem(error, 'Could not save your account. Please try again.'));
      return data;
    },
    (data) => {
      client.setQueryData(ACCOUNT_KEY, data);
      void client.invalidateQueries({ queryKey: ['me'] });
    },
  );
}
