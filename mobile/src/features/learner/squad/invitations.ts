/** The study squads a teacher has asked the learner into, and the learner's yes, no and leaving. */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useCallback } from 'react';

import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import { shortDate } from '@/lib/format/dates';

export type SquadInvitation = components['schemas']['SquadInvitation'];

const KEY = ['learner', 'squads', 'invitations'] as const;

const reason = (error: unknown): Error => new Error((error as { detail?: string } | undefined)?.detail ?? 'Something went wrong. Please try again.');

export function useSquadInvitations(): readonly SquadInvitation[] {
  const { data } = useQuery({
    queryKey: KEY,
    queryFn: async () => {
      const { data: body, error } = await api.GET('/api/v1/learner/squads/invitations/');
      if (error || !body) throw reason(error);
      return body.invitations;
    },
  });
  return data ?? [];
}

/** Says yes or no. A yes opens the squad; either way the squads and invitations are read again. */
export function useAnswerInvitation(): (invitation: number, answer: 'accept' | 'decline') => Promise<void> {
  const client = useQueryClient();
  return async (invitation, answer) => {
    const { data, error } = await api.POST('/api/v1/learner/squads/invitations/{invitation}/', { params: { path: { invitation } }, body: { answer } });
    if (error || !data) throw reason(error);
    await client.invalidateQueries({ queryKey: ['learner', 'squads'] });
    if (data.squad) router.replace({ pathname: '/learn/squads/[id]', params: { id: data.squad } });
  };
}

/** Leaves a squad the learner chose to be in, and goes back to the ones they are still in. */
export function useLeaveSquad(): (slug: string) => Promise<void> {
  const client = useQueryClient();
  return useCallback(async (slug) => {
    const { error } = await api.POST('/api/v1/learner/squads/{slug}/leave/', { params: { path: { slug } } });
    if (error) throw reason(error);
    router.replace('/learn/squads');
    await client.invalidateQueries({ queryKey: ['learner', 'squads'] });
  }, [client]);
}

/** Asks to join a squad, or takes it back; its row then says what the server says. */
export function useAskToJoin(): (slug: string, asking: boolean) => Promise<void> {
  const client = useQueryClient();
  return useCallback(async (slug, asking) => {
    const { data, error } = await api.PUT('/api/v1/learner/squads/{slug}/ask/', { params: { path: { slug } }, body: { asking } });
    if (error || !data) {
      // It is full now, or the teacher has answered: the list is read again beside the reason.
      void client.invalidateQueries({ queryKey: ['learner', 'squads'] });
      throw reason(error);
    }
    client.setQueryData<{ discover?: { id: string }[] }>(['learner', 'squads'], (old) => (old ? { ...old, discover: old.discover?.map((q) => (q.id === slug ? { ...q, asking: data.asking } : q)) } : old));
  }, [client]);
}

/** A day without a time, as "Wed, 6 Jan", the same wherever the device is. */
export const dayName = (day: string): string => shortDate(`${day}T12:00:00`);

const sentence = (words: string): string => (/[.!?]$/.test(words.trim()) ? words.trim() : `${words.trim()}.`);

/** What the card says of an invitation: who asked, what it is for, and what a no means. A phone leaves the squad's size out, as drawn. */
export function invitationWords(i: SquadInvitation, phone: boolean): { title: string; from: string; purpose: string; instead: string } {
  const day = dayName(i.respond_by);
  const about = [`From ${i.teacher || 'your teacher'}`, `${i.level} ${i.subject}`.trim(), ...(phone ? [] : [i.members === 1 ? '1 learner' : `${i.members} learners`])];
  const again = i.status === 'left' ? `You left ${i.squad}` : `You said no to ${i.squad}`;
  return {
    title: i.status === 'open' ? `You are invited to ${i.squad}` : again,
    from: [...about, i.status === 'open' ? `answer by ${day}` : `you can still join until ${day}`].join(' · '),
    purpose: sentence(i.purpose),
    instead: i.status === 'open' ? `If you say no: ${sentence(i.alternative)} Saying no costs you nothing.` : `What you can do instead: ${sentence(i.alternative)}`,
  };
}
