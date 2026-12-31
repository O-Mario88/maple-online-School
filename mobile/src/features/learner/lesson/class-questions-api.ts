/** What a lesson's live class has been asked, and the learner's own answers: /api/v1/learner/lesson/{id}/class-questions/. */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';

export type ClassQuestion = components['schemas']['LearnerClassQuestion'];
/** The option chosen, or what they wrote. */
export type ClassAnswer = { choice: number } | { text: string };

/** How often a class in session is asked for its next question: a few hundred bytes, so a slow line keeps up. */
const LIVE_EVERY = 5000;
const MINUTE = 60_000;
const BEFORE = 15 * MINUTE;
const AFTER = 5 * 60 * MINUTE;

/** Whether a class starting then may be in session now. */
export function inSession(start: string | null, now: number): boolean {
  const at = start ? Date.parse(start) : NaN;
  return now >= at - BEFORE && now <= at + AFTER;
}

/** Whether a question is open whose class is waiting on it; an end task can be left for later. */
export const isWaiting = (questions: readonly ClassQuestion[]) => questions.some((q) => q.open && q.kind !== 'exit');

const keyOf = (lesson: number) => ['learner-lesson', lesson, 'class-questions'] as const;

export function useClassQuestions(lesson: number, start: string | null) {
  return useQuery({
    queryKey: keyOf(lesson),
    retry: false,
    refetchInterval: (q) => (inSession(start, Date.now()) || isWaiting(q.state.data ?? []) ? LIVE_EVERY : false),
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/learner/lesson/{id}/class-questions/', { params: { path: { id: lesson } } });
      if (error || !data) throw new Error('Could not load the class questions.');
      return data.questions;
    },
  });
}

/** Keeps the learner's answer; refused, it throws the API's own words and reads the questions again. */
export function useAnswerClass(lesson: number) {
  const client = useQueryClient();
  return useCallback(
    async (question: number, answer: ClassAnswer): Promise<void> => {
      const { data, error } = await api.PUT('/api/v1/learner/lesson/{id}/class-questions/{question}/', { params: { path: { id: lesson, question } }, body: answer });
      if (error || !data) {
        void client.invalidateQueries({ queryKey: keyOf(lesson) });
        throw new Error((error as { detail?: string } | undefined)?.detail ?? "Couldn't send your answer. Please try again.");
      }
      // A reading already on its way may be older than this answer.
      await client.cancelQueries({ queryKey: keyOf(lesson) });
      client.setQueryData<ClassQuestion[]>(keyOf(lesson), (all) => all?.map((q) => (q.id === question ? data : q)));
    },
    [client, lesson],
  );
}
