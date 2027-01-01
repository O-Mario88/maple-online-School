/**
 * What the lesson page reads and does for a lesson of a teacher's published course: opening it, keeping the place in
 * its video, its notes read and its questions answered. Its teacher's preview keeps nothing.
 */
import { type QueryClient, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';

import { api } from '@/lib/api/client';
import { keepMyPlace, sentFrom } from '@/lib/media/places';

import type { LessonActions, LessonPage } from './lesson-data';
import { sameVideo, type TeacherLesson, teacherLessonPage } from './teacher-lesson-data';

export type TeacherLessonState = { status: 'loading' } | { status: 'failed'; retry: () => void } | { status: 'closed'; why: string; plan: boolean } | { status: 'ready'; page: LessonPage };

type Found = { lesson: TeacherLesson } | { why: string; plan: boolean };

const KEY = 'teacher-lesson';
const NOT_OPEN = [402, 403, 404];
const WHY = 'Choose a lesson from one of your subjects.';

const detail = (error: unknown) => (error as { detail?: string } | undefined)?.detail;

/** The course page and Explore show how far through the course the learner is. */
function refreshCourse(client: QueryClient) {
  void client.invalidateQueries({ queryKey: ['learner', 'teacher-course'] });
  void client.invalidateQueries({ queryKey: ['learner', 'catalogue'] });
}

function useLesson(id: number) {
  return useQuery({
    queryKey: [KEY, id],
    retry: false,
    structuralSharing: (before, now) => {
      const next = now as { lesson?: TeacherLesson };
      return next.lesson ? { lesson: sameVideo((before as { lesson?: TeacherLesson } | undefined)?.lesson, next.lesson) } : now;
    },
    queryFn: async (): Promise<Found> => {
      const { data, error, response } = await api.GET('/api/v1/learner/teacher-courses/lessons/{id}/', { params: { path: { id } } });
      if (NOT_OPEN.includes(response.status)) return { why: detail(error) ?? WHY, plan: (error as { code?: string } | undefined)?.code === 'plan_needed' };
      if (error || !data) throw new Error('Could not load the lesson.');
      return { lesson: data };
    },
  });
}

function useActions(id: number, on: boolean): LessonActions | undefined {
  const client = useQueryClient();
  return useMemo(() => {
    if (!on) return undefined;
    const path = { params: { path: { id } } };
    const refresh = () => {
      void client.invalidateQueries({ queryKey: [KEY, id] });
      refreshCourse(client);
    };
    return {
      // The page offers neither: a teacher's course lesson has no Watch Later and no questions inside its video.
      save: () => Promise.reject(new Error('A subject’s lesson is not saved for later.')),
      answer: () => Promise.reject(new Error('This video has no questions.')),
      async mark(choice, question) {
        if (question === undefined) throw new Error('No question.');
        const { data, error } = await api.POST('/api/v1/learner/teacher-courses/lessons/{id}/check/', { ...path, body: { question, choice } });
        if (error || !data) throw new Error(detail(error) ?? 'Could not mark your answer.');
        refresh();
        return { choice, ...data };
      },
      async tellFault(seconds) {
        const { error } = await api.POST('/api/v1/learner/teacher-courses/lessons/{id}/video-fault/', { ...path, body: { seconds } });
        if (error) throw new Error(detail(error) ?? "Couldn't tell your teacher. Please try again.");
      },
      // The video's link is signed for a while only, and the page keeps its first; a fresh read gives a new one.
      renew() {
        void client.resetQueries({ queryKey: [KEY, id] });
      },
      readNotes() {
        void api.PUT('/api/v1/learner/teacher-courses/lessons/{id}/notes-read/', path).then(({ error }) => !error && refresh());
      },
      place(seconds, finished) {
        const at = Math.max(0, Math.round(seconds));
        // Opened again before Maple has it, the lesson still starts from here.
        client.setQueryData<Found>([KEY, id], (found) => (found && 'lesson' in found ? { lesson: { ...found.lesson, place: { ...found.lesson.place, seconds: at } } } : found));
        keepMyPlace(client, `teacher-lesson.${id}`, { seconds: at, finished }, async (place, heldMs) => {
          const { response } = await api.PUT('/api/v1/learner/teacher-courses/lessons/{id}/progress/', { ...path, body: { ...place, held_ms: heldMs }, keepalive: true });
          const sent = sentFrom(response.status);
          if (sent === 'kept') refresh();
          return sent;
        });
      },
    };
  }, [client, id, on]);
}

export function useTeacherLessonPage(id: number, startAt?: number): TeacherLessonState {
  const client = useQueryClient();
  const found = useLesson(id);
  const lesson = found.data && 'lesson' in found.data ? found.data.lesson : undefined;
  const taking = lesson !== undefined && !lesson.preview;
  const actions = useActions(id, taking);
  useEffect(() => {
    if (!taking) return;
    void api.PUT('/api/v1/learner/teacher-courses/lessons/{id}/opened/', { params: { path: { id } } }).then(({ error }) => !error && refreshCourse(client));
  }, [client, id, taking]);
  if (lesson) return { status: 'ready', page: teacherLessonPage(lesson, actions, startAt) };
  if (found.isError) return { status: 'failed', retry: () => void found.refetch() };
  if (found.data && 'why' in found.data) return { status: 'closed', why: found.data.why, plan: found.data.plan };
  return { status: 'loading' };
}
