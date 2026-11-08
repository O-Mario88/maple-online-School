/** The School Network content API (posts, answers, reactions, comments, reports, follows, moderation). */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import type { components, paths } from '@/lib/api/schema';

import type { ApiNetPost } from './from-api';

export type NetTab = NonNullable<NonNullable<paths['/api/v1/network/feed/']['get']['parameters']['query']>['tab']>;
export type NetPostInput = components['schemas']['NetPostInput'];
export type NetAnswer = components['schemas']['NetAnswer'];

function fail(error: { detail?: string } | undefined, fallback: string): never {
  throw new Error(error?.detail ?? fallback);
}

const FEED = ['network', 'feed'] as const;

/** The posts the signed-in person may see on a tab. */
export function useNetFeed(tab: NetTab = 'all') {
  return useQuery({
    queryKey: [...FEED, tab],
    queryFn: async (): Promise<ApiNetPost[]> => {
      const { data, error } = await api.GET('/api/v1/network/feed/', { params: { query: { tab } } });
      if (error || !data) fail(error, 'Could not load School Network.');
      return data.results;
    },
  });
}

/** One post the viewer can see (404 when they can't). */
export function useNetPost(id: number | null) {
  return useQuery({
    queryKey: [...FEED, 'post', id],
    enabled: id != null,
    queryFn: async (): Promise<ApiNetPost> => {
      const { data, error } = await api.GET('/api/v1/network/posts/{id}/', { params: { path: { id: id as number } } });
      if (error || !data) fail(error, 'Could not load that post.');
      return data;
    },
  });
}

function useFeedMutation<I, O>(run: (input: I) => Promise<O>) {
  const client = useQueryClient();
  return useMutation({ mutationFn: run, onSuccess: () => void client.invalidateQueries({ queryKey: ['network'] }) });
}

export function useCreatePost() {
  return useFeedMutation(async (body: NetPostInput) => {
    const { data, error } = await api.POST('/api/v1/network/posts/', { body });
    if (error || !data) fail(error, 'Could not post.');
    return data;
  });
}

export type Reaction = 'like' | 'helpful' | 'save' | 'join';

export function useReact() {
  return useFeedMutation(async ({ id, kind, on }: { id: number; kind: Reaction; on: boolean }) => {
    const params = { params: { path: { id, kind } } };
    const { error } = on ? await api.PUT('/api/v1/network/posts/{id}/reactions/{kind}/', params) : await api.DELETE('/api/v1/network/posts/{id}/reactions/{kind}/', params);
    if (error) fail(error, 'Could not save that.');
  });
}

export function useAnswers(id: number | null) {
  return useQuery({
    queryKey: ['network', 'answers', id],
    enabled: id != null,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/network/posts/{id}/answers/', { params: { path: { id: id as number } } });
      if (error || !data) fail(error, 'Could not load the answers.');
      return data;
    },
  });
}

export function useAnswer() {
  return useFeedMutation(async ({ id, body }: { id: number; body: string }) => {
    const { data, error } = await api.POST('/api/v1/network/posts/{id}/answers/', { params: { path: { id } }, body: { body } });
    if (error || !data) fail(error, 'Could not send your answer.');
    return data;
  });
}

export function useFeedback() {
  return useFeedMutation(async ({ id, feedback, helpful }: { id: number; feedback: string; helpful: boolean }) => {
    const { error } = await api.POST('/api/v1/network/answers/{id}/feedback/', { params: { path: { id } }, body: { feedback, helpful } });
    if (error) fail(error, 'Could not save your feedback.');
  });
}

export function useComment() {
  return useFeedMutation(async ({ id, body }: { id: number; body: string }) => {
    const { data, error } = await api.POST('/api/v1/network/posts/{id}/comments/', { params: { path: { id } }, body: { body } });
    if (error || !data) fail(error, 'Could not send your comment.');
    return data;
  });
}

export function useReport() {
  return useFeedMutation(async ({ id, reason }: { id: number; reason: string }) => {
    const { error } = await api.POST('/api/v1/network/posts/{id}/report/', { params: { path: { id } }, body: { reason } });
    if (error) fail(error, 'Could not send your report.');
  });
}

export function useFollowSchool() {
  return useFeedMutation(async ({ id, on }: { id: number; on: boolean }) => {
    const params = { params: { path: { id } } };
    const { error } = on ? await api.PUT('/api/v1/network/schools/{id}/follow/', params) : await api.DELETE('/api/v1/network/schools/{id}/follow/', params);
    if (error) fail(error, 'Could not update who you follow.');
  });
}

export function useModeration(enabled: boolean) {
  return useQuery({
    queryKey: ['network', 'moderation'],
    enabled,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/network/moderation/');
      if (error || !data) fail(error, 'Could not load the moderation queue.');
      return data.results;
    },
  });
}

export function useModerate() {
  return useFeedMutation(async ({ id, decision }: { id: number; decision: 'publish' | 'remove' }) => {
    const { error } = await api.POST('/api/v1/network/posts/{id}/moderate/', { params: { path: { id } }, body: { decision } });
    if (error) fail(error, 'Could not save the decision.');
  });
}
