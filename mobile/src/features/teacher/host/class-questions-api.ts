/** The questions put to a live class, for its teacher: /api/v1/live-sessions/live-session/{id}/questions/. */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';

export type ClassQuestions = components['schemas']['ClassQuestions'];
export type ClassQuestion = components['schemas']['ClassQuestion'];
export type ClassQuestionInput = components['schemas']['ClassQuestionInput'];

const OPEN_EVERY = 3000;
const SEND_FAILED = 'That didn’t go through. Please try again.';
const keyOf = (session: number | null) => ['live-sessions', session, 'questions'] as const;

export function useClassQuestions(session: number | null) {
  return useQuery({
    queryKey: keyOf(session),
    enabled: session !== null,
    // While a question is open, the count of answers follows the class.
    refetchInterval: (q) => (q.state.data?.questions.some((x) => x.state === 'open') ? OPEN_EVERY : false),
    queryFn: async (): Promise<ClassQuestions> => {
      const { data, error } = await api.GET('/api/v1/live-sessions/live-session/{id}/questions/', { params: { path: { id: session as number } } });
      if (error || !data) throw new Error('Could not load the class questions.');
      return data;
    },
  });
}

/** What the teacher does to a question; each answers the API's refusal in its own words, or nothing when done. */
export interface QuestionActions {
  ask: (input: ClassQuestionInput) => Promise<string | undefined>;
  /** Puts it to the class, closing by itself after `seconds`, or when the teacher closes it. */
  open: (question: number, seconds?: number) => Promise<string | undefined>;
  close: (question: number) => Promise<string | undefined>;
  remove: (question: number) => Promise<string | undefined>;
  /** Shows these learners' solutions to the class, without names, and no others. */
  share: (question: number, learners: number[]) => Promise<string | undefined>;
}

export function useQuestionActions(session: number | null): QuestionActions {
  const client = useQueryClient();
  return useMemo(() => {
    const id = session as number;
    const one = (question: number) => ({ params: { path: { id, question } } });
    const keep = async (call: Promise<{ data?: ClassQuestions; error?: unknown }>) => {
      try {
        const { data, error } = await call;
        if (error || !data) {
          void client.invalidateQueries({ queryKey: keyOf(session) });
          return (error as { detail?: string } | undefined)?.detail ?? SEND_FAILED;
        }
        // A reading already on its way may be older than this change.
        await client.cancelQueries({ queryKey: keyOf(session) });
        client.setQueryData(keyOf(session), data);
        return undefined;
      } catch {
        return SEND_FAILED;
      }
    };
    const base = '/api/v1/live-sessions/live-session/{id}/questions/';
    return {
      ask: (input) => keep(api.POST(base, { params: { path: { id } }, body: input })),
      open: (q, seconds) => keep(api.POST(`${base}{question}/open/`, { ...one(q), body: seconds === undefined ? {} : { seconds } })),
      close: (q) => keep(api.POST(`${base}{question}/close/`, one(q))),
      remove: (q) => keep(api.DELETE(`${base}{question}/`, one(q))),
      share: (q, learners) => keep(api.PUT(`${base}{question}/shared/`, { ...one(q), body: { learners } })),
    };
  }, [client, session]);
}
