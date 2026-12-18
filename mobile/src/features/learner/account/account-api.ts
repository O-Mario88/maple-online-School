/**
 * The learner's account (GET /api/v1/learner/account/) and saving what they set themselves
 * (PUT, the name and their daily goal and study time; PUT settings/, their five switches). Their class
 * and subjects save as their set-up.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useMe } from '@/lib/auth/auth-context';

import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import { useSubmit } from '@/lib/api/use-submit';

type Changes = components['schemas']['LearnerAccountChanges'];
type Account = components['schemas']['LearnerAccount'];
type Switches = components['schemas']['LearnerSettings'];

const ACCOUNT_KEY = ['learner', 'account'] as const;
const STALE_MS = 60_000;

const problem = (error: unknown, fallback: string) => (error as { detail?: string } | undefined)?.detail ?? fallback;

export function useLearnerAccount(enabled = true) {
  return useQuery({
    queryKey: ACCOUNT_KEY,
    enabled,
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

/**
 * Saves the switches as the learner flips them: the switch moves at once, and moves back with a message
 * when the save fails. Each save sends every switch, so quick flips of two switches both land.
 */
export function useSaveSwitches(onFailed: (message: string) => void) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (body: Switches) => {
      const { data, error } = await api.PUT('/api/v1/learner/account/settings/', { body });
      if (error || !data) throw new Error(problem(error, 'Could not save that setting. Please try again.'));
      return data;
    },
    onMutate: (body: Switches) => {
      const before = client.getQueryData<Account>(ACCOUNT_KEY);
      if (before) client.setQueryData<Account>(ACCOUNT_KEY, { ...before, settings: body });
      return { before };
    },
    onError: (error, _body, context) => {
      if (context?.before) client.setQueryData(ACCOUNT_KEY, context.before);
      onFailed(error.message);
    },
    onSuccess: (data) => client.setQueryData(ACCOUNT_KEY, data),
  });
}

/** The signed-in learner's switches; null for anyone else, and until they load. */
export function useMySwitches(): Switches | null {
  const me = useMe();
  const account = useLearnerAccount(me.data?.role === 'student');
  return account.data?.settings ?? null;
}
