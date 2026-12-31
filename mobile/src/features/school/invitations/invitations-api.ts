/**
 * A person's own school invitations: the memberships the API lists for them that are still pending, and the calls that
 * accept or decline one. Accepting changes which schools they belong to, so every cached answer is refreshed.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import { useMe } from '@/lib/auth/auth-context';
import type { SchoolMember } from '@/lib/school/types';

export const INVITATIONS_KEY = ['my-invitations'] as const;

export type Answer = 'accept' | 'decline';
export type LearnerInvitation = components['schemas']['LearnerInvitation'];

/** The invitations still waiting for this person, in the order the API lists them. */
export function waitingFor(members: readonly SchoolMember[], me: number): SchoolMember[] {
  return members.filter((m) => m.user === me && m.status === 'pending');
}

function fail(error: unknown, fallback: string): never {
  const detail = (error as { detail?: string } | undefined)?.detail;
  throw new Error(detail ?? fallback);
}

export function useMyInvitations() {
  const me = useMe().data?.id;
  return useQuery({
    queryKey: [...INVITATIONS_KEY, me],
    enabled: me != null,
    queryFn: async (): Promise<SchoolMember[]> => {
      const { data, error } = await api.GET('/api/v1/institution-memberships/');
      if (error || !data) fail(error, 'Could not load your invitations.');
      return waitingFor(data.results, me as number);
    },
  });
}

export function useAnswerInvitation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, answer }: { id: number; answer: Answer }) => {
      const path = answer === 'accept' ? '/api/v1/institution-memberships/{id}/accept/' : '/api/v1/institution-memberships/{id}/decline/';
      const { error } = await api.POST(path, { params: { path: { id } } });
      if (error) fail(error, answer === 'accept' ? 'Could not accept the invitation.' : 'Could not decline the invitation.');
    },
    onSuccess: () => client.invalidateQueries(),
  });
}

/** Schools asking a learner to join them: the signed-in learner's own, or their child's. */
export function useLearnerInvitations() {
  const me = useMe().data?.id;
  return useQuery({
    queryKey: [...INVITATIONS_KEY, 'learner', me],
    enabled: me != null,
    queryFn: async (): Promise<LearnerInvitation[]> => {
      const { data, error } = await api.GET('/api/v1/learner-invitations/');
      if (error || !data) fail(error, 'Could not load your invitations.');
      return data.invitations;
    },
  });
}

export function useAnswerLearnerInvitation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, answer }: { id: number; answer: Answer }) => {
      const { data, error } = await api.POST('/api/v1/learner-invitations/{invitation}/answer/', { params: { path: { invitation: id } }, body: { accept: answer === 'accept' } });
      if (error || !data) fail(error, 'Your answer didn’t go through. Please try again.');
      return data.status;
    },
    onSuccess: () => client.invalidateQueries(),
  });
}
