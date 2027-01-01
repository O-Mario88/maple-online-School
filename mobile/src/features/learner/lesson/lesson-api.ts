/**
 * What the lesson page reads and does in a real build: the learner's lesson (GET /api/v1/learner/lesson/,
 * the one named or with none their latest), and its controls: saving it to Watch Later, answering the
 * quick check, marking the notes read and keeping the learner's place in the video. Each control (keeping
 * the place, only at the end) refreshes the page, so its progress card follows what the learner did.
 */
import { useQueryClient, useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import { keepMyPlace, sentFrom } from '@/lib/media/places';

import { type LessonActions, type LessonMark, type LessonPage, lessonFromApi } from './lesson-data';

export type LessonState = { status: 'loading' } | { status: 'failed'; retry: () => void } | { status: 'missing' } | { status: 'plan'; why: string } | { status: 'ready'; page: LessonPage; id: number };

const KEY = 'learner-lesson';
/** The video lessons page shows the same saves and places. */
const VIDEOS_KEY = ['learner', 'video-lessons'] as const;
/** Watching counts in the course and on the subject's page. */
const COUNTED_IN = [['learner', 'course'], ['learner', 'subjects']] as const;

type Lesson = components['schemas']['LearnerLesson'];
type Found = { lesson: Lesson } | { why: string } | null;

function placedAt(found: Found | undefined, lesson: number, seconds: number): Found | undefined {
  if (!found || !('lesson' in found) || found.lesson.id !== lesson) return found;
  return { lesson: { ...found.lesson, place: { ...found.lesson.place, seconds } } };
}

function useLearnerLesson(id: number | null) {
  return useQuery({
    queryKey: [KEY, id],
    retry: false,
    queryFn: async (): Promise<Found> => {
      const { data, error, response } = await api.GET('/api/v1/learner/lesson/', { params: { query: id === null ? {} : { id } } });
      if (response.status === 404) return null;
      if (response.status === 402) return { why: (error as { detail?: string } | undefined)?.detail ?? 'This lesson needs a plan.' };
      if (error || !data) throw new Error('Could not load the lesson.');
      return { lesson: data };
    },
  });
}

/** The controls of lesson `lesson`, each refreshing the page (and the video lessons) when done. */
function useLessonActions(lesson: number | undefined): LessonActions | undefined {
  const client = useQueryClient();
  return useMemo(() => {
    if (lesson === undefined) return undefined;
    const path = { params: { path: { id: lesson } } };
    const refresh = () => {
      void client.invalidateQueries({ queryKey: [KEY] });
      void client.invalidateQueries({ queryKey: VIDEOS_KEY });
    };
    const done = (error: unknown, what: string) => {
      if (error) throw new Error(`Could not ${what}.`);
      refresh();
    };
    return {
      async save(on: boolean) {
        const { error } = on ? await api.PUT('/api/v1/learner/lesson/{id}/saved/', path) : await api.DELETE('/api/v1/learner/lesson/{id}/saved/', path);
        done(error, on ? 'save the lesson' : 'unsave the lesson');
      },
      async mark(choice: number): Promise<LessonMark> {
        const { data, error } = await api.POST('/api/v1/learner/lesson/{id}/check/', { ...path, body: { choice } });
        if (error || !data) throw new Error('Could not mark your answer.');
        refresh();
        return { choice, ...data };
      },
      async answer(prompt: number, text: string, skipped: boolean) {
        const { data, error } = await api.PUT('/api/v1/learner/lesson/{id}/prompts/{prompt}/', { params: { path: { id: lesson, prompt } }, body: { text, skipped } });
        if (error || !data) throw new Error((error as { detail?: string } | undefined)?.detail ?? "Couldn't keep your answer. Please try again.");
        refresh();
        return data;
      },
      async tellFault(seconds: number) {
        const { error } = await api.POST('/api/v1/learner/lesson/{id}/video-fault/', { ...path, body: { seconds } });
        if (error) throw new Error((error as { detail?: string }).detail ?? "Couldn't tell your teacher. Please try again.");
      },
      readNotes() {
        void api.PUT('/api/v1/learner/lesson/{id}/notes-read/', path).then(({ error }) => !error && refresh());
      },
      place(seconds: number, finished: boolean) {
        const at = Math.max(0, Math.round(seconds));
        // Opened again before Maple has it, the lesson still starts from here.
        client.setQueriesData<Found>({ queryKey: [KEY] }, (found) => placedAt(found, lesson, at));
        keepMyPlace(client, `lesson.${lesson}`, { seconds: at, finished }, async (place, heldMs) => {
          const { response } = await api.PUT('/api/v1/learner/video-lessons/{id}/progress/', { ...path, body: { seconds: place.seconds, held_ms: heldMs }, keepalive: true });
          const sent = sentFrom(response.status);
          if (sent !== 'kept') return sent;
          for (const queryKey of COUNTED_IN) void client.invalidateQueries({ queryKey });
          // Only reaching the end changes the page (its progress card); the video lessons page shows the place.
          if (place.finished) refresh();
          else void client.invalidateQueries({ queryKey: VIDEOS_KEY });
          return sent;
        });
      },
    };
  }, [client, lesson]);
}

/** The lesson page for this id (from the route), or for the learner's latest lesson. */
export function useLessonPage(id: number | null, startAt?: number): LessonState {
  const found = useLearnerLesson(id);
  const lesson = found.data && 'lesson' in found.data ? found.data.lesson : undefined;
  const actions = useLessonActions(lesson?.id);
  if (found.isError) return { status: 'failed', retry: () => void found.refetch() };
  if (found.isPending) return { status: 'loading' };
  if (lesson) return { status: 'ready', page: lessonFromApi(lesson, actions, startAt), id: lesson.id };
  if (found.data && 'why' in found.data) return { status: 'plan', why: found.data.why };
  return { status: 'missing' };
}
