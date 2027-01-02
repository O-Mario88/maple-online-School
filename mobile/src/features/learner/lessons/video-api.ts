/** The learner's video lessons (GET /api/v1/learner/video-lessons/), as the Video Lessons page draws them. */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { useMySwitches } from '@/features/learner/account/account-api';
import { api, API_URL } from '@/lib/api/client';
import { onMobileData } from '@/lib/network/mobile-data';

import { videoHubFromApi } from './video-data';
import type { LessonKeeper } from './videoLessons';

const STALE_MS = 60_000;

const problem = (error: unknown, fallback: string) => (error as { detail?: string } | undefined)?.detail ?? fallback;

/** Everything kept about the learner's videos: their lessons, and their recorded live classes under it. */
export const VIDEO_LESSONS_KEY = ['learner', 'video-lessons'] as const;

export function useVideoHub() {
  return useQuery({
    queryKey: VIDEO_LESSONS_KEY,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/learner/video-lessons/');
      if (error || !data) throw new Error(problem(error, 'Could not load your video lessons.'));
      return data;
    },
    select: (data) => videoHubFromApi(data, API_URL),
    staleTime: STALE_MS,
  });
}

/**
 * Keeps what the learner saves and where they are in a lesson (PUT/DELETE …/{id}/saved/{list}/, PUT …/{id}/progress/),
 * and holds downloads on mobile data while their "Download lessons on Wi-Fi only" switch is on.
 */
export function useLessonKeeper(): LessonKeeper {
  const client = useQueryClient();
  const wifiOnly = useMySwitches()?.wifi_only_downloads ?? true;
  return useMemo<LessonKeeper>(() => {
    const done = async (error: unknown, fallback: string) => {
      if (error) throw new Error(problem(error, fallback));
      await client.invalidateQueries({ queryKey: VIDEO_LESSONS_KEY });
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
      canDownload: async () => !wifiOnly || !(await onMobileData()),
    };
  }, [client, wifiOnly]);
}
