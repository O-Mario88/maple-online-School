/** The learner's video lessons (GET /api/v1/learner/video-lessons/), as the Video Lessons page draws them. */
import { useQuery } from '@tanstack/react-query';

import { api, API_URL } from '@/lib/api/client';

import { videoHubFromApi } from './video-data';

const STALE_MS = 60_000;

const problem = (error: unknown, fallback: string) => (error as { detail?: string } | undefined)?.detail ?? fallback;

export function useVideoHub() {
  return useQuery({
    queryKey: ['learner', 'video-lessons'],
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/learner/video-lessons/');
      if (error || !data) throw new Error(problem(error, 'Could not load your video lessons.'));
      return data;
    },
    select: (data) => videoHubFromApi(data, API_URL),
    staleTime: STALE_MS,
  });
}
