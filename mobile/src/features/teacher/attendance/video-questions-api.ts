/** The questions in a lesson's newest recording on the Go API: GET and PUT /api/v1/lessons/lesson/{id}/video-prompts/. */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';

const SEND_FAILED = 'That didn’t go through. Please try again.';
const keyOf = (lesson: number) => ['teacher', 'video-questions', lesson] as const;
const path = (id: number) => ({ params: { path: { id } } });

export function useVideoQuestions(lesson: number) {
  return useQuery({
    queryKey: keyOf(lesson),
    // Opened again, it shows the answers that came in since; it never reloads under a teacher who is writing.
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/lessons/lesson/{id}/video-prompts/', path(lesson));
      if (error || !data) throw new Error('Could not load the questions.');
      return data;
    },
  });
}

/** Saves every question the recording should have; answers the API's refusal in its own words, or nothing. */
export function useSaveVideoQuestions(lesson: number) {
  const client = useQueryClient();
  return useCallback(
    async (body: components['schemas']['LessonVideoPromptsInput']): Promise<string | undefined> => {
      try {
        const { data, error } = await api.PUT('/api/v1/lessons/lesson/{id}/video-prompts/', { ...path(lesson), body });
        if (error || !data) return (error as { detail?: string } | undefined)?.detail ?? SEND_FAILED;
        client.setQueryData(keyOf(lesson), data);
        return undefined;
      } catch {
        return SEND_FAILED;
      }
    },
    [client, lesson],
  );
}
