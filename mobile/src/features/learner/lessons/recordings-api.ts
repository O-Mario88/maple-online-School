/** The learner's recorded live lessons (GET /api/v1/learner/video-lessons/recordings/), a page at a time. */
import { keepPreviousData, useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';

import type { RecordingsAsked } from './recordings';
import { VIDEO_LESSONS_KEY } from './video-api';

const STALE_MS = 60_000;

export function useRecordings(asked: RecordingsAsked) {
  const q = asked.words.trim();
  return useQuery({
    // Under the lessons' key: keeping a place in a lesson reads both again.
    queryKey: [...VIDEO_LESSONS_KEY, 'recordings', { ...asked, words: q }],
    queryFn: async () => {
      const query = { page: asked.page, ...(asked.subject ? { subject: asked.subject } : {}), ...(asked.days ? { days: asked.days } : {}), ...(q ? { q } : {}) };
      const { data, error } = await api.GET('/api/v1/learner/video-lessons/recordings/', { params: { query } });
      if (error || !data) throw new Error((error as { detail?: string } | undefined)?.detail ?? 'Could not load your recorded lessons.');
      return data;
    },
    placeholderData: keepPreviousData,
    staleTime: STALE_MS,
  });
}
