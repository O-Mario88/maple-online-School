/**
 * What the lesson page reads in a real build: the named lesson (or, with none named, the learner's most
 * recent one), its recordings and their classes' live sessions.
 */
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { api } from '@/lib/api/client';
import { useLessons, useLiveSessions } from '@/lib/lessons/queries';

import { type LessonPage, lessonFromApi, pickLesson } from './lesson-data';

export type LessonState =
  | { status: 'loading' }
  | { status: 'failed'; retry: () => void }
  | { status: 'missing' }
  | { status: 'ready'; page: LessonPage };

function useNamedLesson(id: number | null) {
  return useQuery({
    queryKey: ['lessons', id],
    enabled: id !== null,
    retry: false,
    queryFn: async () => {
      const { data, error, response } = await api.GET('/api/v1/lessons/lesson/{id}/', { params: { path: { id: id ?? 0 } } });
      if (response.status === 404) return null;
      if (error || !data) throw new Error('Could not load the lesson.');
      return data;
    },
  });
}

function useRecordings(lesson: number | undefined) {
  return useQuery({
    queryKey: ['lesson-recordings', lesson],
    enabled: lesson !== undefined,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/lessons/lesson-recording/', { params: { query: { lesson: lesson ?? 0 } } });
      if (error || !data) throw new Error('Could not load the recordings.');
      return data.results;
    },
  });
}

/** The lesson page for this id (from the route), or for the learner's most recent lesson. */
export function useLessonPage(id: number | null): LessonState {
  const now = useMemo(() => new Date(), []);
  const named = useNamedLesson(id);
  const list = useLessons();
  const source = id === null ? list : named;
  const lesson = id === null ? pickLesson(list.data ?? [], now) : (named.data ?? undefined);
  const recordings = useRecordings(lesson?.id);
  const sessions = useLiveSessions();

  if (source.isError) return { status: 'failed', retry: () => void source.refetch() };
  if (source.isPending) return { status: 'loading' };
  if (!lesson) return { status: 'missing' };
  if (recordings.isError) return { status: 'failed', retry: () => void recordings.refetch() };
  if (recordings.isPending) return { status: 'loading' };
  return { status: 'ready', page: lessonFromApi({ lesson, recordings: recordings.data, sessions: sessions.data ?? [] }) };
}
