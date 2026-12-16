/** The learner's video lessons (GET /api/v1/learner/video-lessons/), as the Video Lessons page draws them. */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { api, API_URL } from '@/lib/api/client';

import { videoHubFromApi } from './video-data';
import type { LessonKeeper } from './videoLessons';

const STALE_MS = 60_000;

const problem = (error: unknown, fallback: string) => (error as { detail?: string } | undefined)?.detail ?? fallback;

const KEY = ['learner', 'video-lessons'] as const;

export function useVideoHub() {
  return useQuery({
    queryKey: KEY,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/learner/video-lessons/');
      if (error || !data) throw new Error(problem(error, 'Could not load your video lessons.'));
      return data;
    },
    select: (data) => videoHubFromApi(data, API_URL),
    staleTime: STALE_MS,
  });
}

/** Keeps what the learner saves and where they are in a lesson (PUT/DELETE …/{id}/saved/{list}/, PUT …/{id}/progress/). */
export function useLessonKeeper(): LessonKeeper {
  const client = useQueryClient();
  return useMemo<LessonKeeper>(() => {
    const done = async (error: unknown, fallback: string) => {
      if (error) throw new Error(problem(error, fallback));
      await client.invalidateQueries({ queryKey: KEY });
    };
    return {
      save: async (id, list, on) => {
        const params = { params: { path: { id: Number(id), list } } };
        const { error } = on
          ? await api.PUT('/api/v1/learner/video-lessons/{id}/saved/{list}/', params)
          : await api.DELETE('/api/v1/learner/video-lessons/{id}/saved/{list}/', params);
        await done(error, 'Could not save the lesson.');
      },
      place: async (id, seconds) => {
        const { error } = await api.PUT('/api/v1/learner/video-lessons/{id}/progress/', { params: { path: { id: Number(id) } }, body: { seconds } });
        await done(error, 'Could not keep your place in the lesson.');
      },
    };
  }, [client]);
}
