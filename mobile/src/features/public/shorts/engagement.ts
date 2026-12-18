/**
 * Views, ratings and comments on Maple Shorts (Edwin, 18 Dec 2026: "Add the view counts, ratings and comments.
 * and they should be swiped just like Youtube shorts or facebook reels."). The design's rail rates a short with
 * like and dislike. A design build rates on the screen only; a real build keeps the rating through the API and
 * asks a visitor to sign in first. Watching and reading need no account.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';

import { api } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/auth-context';
import { toast } from '@/lib/toast';

export type Rating = -1 | 0 | 1;

const REACTIONS = ['shorts', 'reactions'] as const;
const STALE_MS = 60_000;

/** Counts one view of a short; a view that fails to count is not worth troubling the viewer with. */
export function countView(id: string) {
  void api.POST('/api/v1/site/shorts/{id}/views/', { params: { path: { id } } }).catch(() => undefined);
}

/** Sends a visitor to sign in, after closing whatever full-screen view they were in. */
export function signInFirst(leave?: () => void) {
  leave?.();
  router.push('/sign-in');
}

function useMyReactions(enabled: boolean) {
  return useQuery({
    queryKey: REACTIONS,
    enabled,
    staleTime: STALE_MS,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/shorts/reactions/');
      if (error || !data) throw new Error('Could not load your ratings.');
      return data;
    },
  });
}

/** A short's likes and the person's own rating, with rate() to like or dislike (again to take it back). */
export function useShortRating(clip: { id: string; likes: number }, live: boolean, leave?: () => void) {
  const { status } = useAuth();
  const signedIn = status === 'signedIn';
  const queryClient = useQueryClient();
  const mine = useMyReactions(live && signedIn);
  const kept: Rating = mine.data?.liked.includes(clip.id) ? 1 : mine.data?.disliked.includes(clip.id) ? -1 : 0;
  const [local, setLocal] = useState<{ rating: Rating; likes: number } | null>(null);
  const rating = local?.rating ?? kept;
  const likes = local?.likes ?? clip.likes;

  const rate = async (want: 1 | -1) => {
    const next: Rating = rating === want ? 0 : want;
    const guess = likes + (next === 1 ? 1 : 0) - (rating === 1 ? 1 : 0);
    if (!live) {
      setLocal({ rating: next, likes: guess });
      return;
    }
    if (!signedIn) {
      signInFirst(leave);
      return;
    }
    const before = local;
    setLocal({ rating: next, likes: guess });
    const { data, error } = await api
      .PUT('/api/v1/shorts/{id}/reaction/', { params: { path: { id: clip.id } }, body: { value: next } })
      .catch(() => ({ data: undefined, error: true }));
    if (error || !data) {
      setLocal(before);
      toast('Could not save your rating. Please try again.');
      return;
    }
    setLocal({ rating: data.mine as Rating, likes: data.likes });
    void queryClient.invalidateQueries({ queryKey: REACTIONS });
  };

  return { rating, likes, rate };
}

/** A short's comment count and newest comments; loaded once the sheet opens. */
export function useShortComments(id: string, enabled: boolean) {
  return useQuery({
    queryKey: ['shorts', id, 'comments'],
    enabled,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/site/shorts/{id}/comments/', { params: { path: { id } } });
      if (error || !data) throw new Error('Could not load the comments.');
      return data;
    },
  });
}
