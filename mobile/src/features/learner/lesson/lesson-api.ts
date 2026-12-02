/**
 * What the lesson page reads in a real build: the named lesson (or, with none named, the learner's most
 * recent one), its recordings and notes, their classes' lessons and live sessions, and the lesson's
 * curriculum topic with its subject and competencies. Only the lesson and its recordings are needed to
 * draw the page; the rest fills it in as it loads.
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
  | { status: 'ready'; page: LessonPage; id: number };

const STALE_MS = 60_000;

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

function useNotes(lesson: number | undefined) {
  return useQuery({
    queryKey: ['lesson-notes', lesson],
    enabled: lesson !== undefined,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/lessons/lesson-note/', { params: { query: { lesson: lesson ?? 0 } } });
      if (error || !data) throw new Error('Could not load the notes.');
      return data.results;
    },
  });
}

/** The lesson's curriculum topic, its subject's name and its competencies. */
function useTopic(topic: number | null | undefined) {
  const enabled = typeof topic === 'number';
  const found = useQuery({
    queryKey: ['curriculum', 'topic', topic],
    enabled,
    staleTime: STALE_MS,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/curriculum/topics/{id}/', { params: { path: { id: topic ?? 0 } } });
      if (error || !data) throw new Error('Could not load the topic.');
      return data;
    },
  });
  const subjectId = found.data?.subject;
  const subject = useQuery({
    queryKey: ['curriculum', 'subject', subjectId],
    enabled: subjectId !== undefined,
    staleTime: STALE_MS,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/curriculum/subjects/{id}/', { params: { path: { id: subjectId ?? 0 } } });
      if (error || !data) throw new Error('Could not load the subject.');
      return data.name;
    },
  });
  const competencies = useQuery({
    queryKey: ['curriculum', 'competencies', topic],
    enabled,
    staleTime: STALE_MS,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/curriculum/topic-competencies/', { params: { query: { topic: topic ?? 0 } } });
      if (error || !data) throw new Error('Could not load the topic’s competencies.');
      return data.results;
    },
  });
  return { topic: found.data ?? null, subject: subject.data ?? null, competencies: competencies.data ?? [] };
}

/** The lesson page for this id (from the route), or for the learner's most recent lesson. */
export function useLessonPage(id: number | null): LessonState {
  const now = useMemo(() => new Date(), []);
  const named = useNamedLesson(id);
  const list = useLessons();
  const source = id === null ? list : named;
  const lesson = id === null ? pickLesson(list.data ?? [], now) : (named.data ?? undefined);
  const recordings = useRecordings(lesson?.id);
  const notes = useNotes(lesson?.id);
  const sessions = useLiveSessions();
  const topic = useTopic(lesson?.topic);

  if (source.isError) return { status: 'failed', retry: () => void source.refetch() };
  if (source.isPending) return { status: 'loading' };
  if (!lesson) return { status: 'missing' };
  if (recordings.isError) return { status: 'failed', retry: () => void recordings.refetch() };
  if (recordings.isPending) return { status: 'loading' };
  const page = lessonFromApi({
    lesson,
    recordings: recordings.data,
    sessions: sessions.data ?? [],
    topic: topic.topic,
    subject: topic.subject,
    competencies: topic.competencies,
    notes: notes.data ?? [],
    lessons: list.data ?? [],
  });
  return { status: 'ready', page, id: lesson.id };
}
