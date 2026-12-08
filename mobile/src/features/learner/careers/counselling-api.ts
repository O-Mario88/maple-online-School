/**
 * The learner's career counselling on the API: counsellors, free times and their sessions
 * (GET /api/v1/learner/counselling/), booking, moving and cancelling a session, and one session's room
 * (GET /api/v1/learner/counselling/sessions/{id}/).
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { api } from '@/lib/api/client';
import { toast } from '@/lib/toast';

const COUNSELLING_KEY = ['learner', 'counselling'] as const;
const STALE_MS = 30_000;
/** How often the call screen asks again, so the room opens on time. */
export const SESSION_REFRESH_MS = 30_000;

const problem = (error: unknown, fallback: string) => (error as { detail?: string } | undefined)?.detail ?? fallback;

export function useCounselling() {
  return useQuery({
    queryKey: COUNSELLING_KEY,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/learner/counselling/');
      if (error || !data) throw new Error(problem(error, 'Could not load counselling.'));
      return data;
    },
    staleTime: STALE_MS,
  });
}

export function useCounsellingSession(id: string) {
  const booking = Number(id);
  return useQuery({
    queryKey: [...COUNSELLING_KEY, 'session', booking],
    enabled: Number.isInteger(booking) && booking > 0,
    queryFn: async () => {
      const { data, error, response } = await api.GET('/api/v1/learner/counselling/sessions/{id}/', { params: { path: { id: booking } } });
      if (response.status === 404) return null;
      if (error || !data) throw new Error(problem(error, 'Could not load this session.'));
      return data;
    },
    refetchInterval: SESSION_REFRESH_MS,
  });
}

export interface CounsellingActions {
  book: (slot: string, topic: string, replaces?: string) => void;
  cancel: (session: string) => void;
}

/** Booking, moving and cancelling, each saying how it went; the list is fetched again after each. */
export function useCounsellingActions(): CounsellingActions {
  const client = useQueryClient();
  return useMemo(() => {
    const refresh = () => client.invalidateQueries({ queryKey: COUNSELLING_KEY });
    return {
      book: (slot, topic, replaces) => {
        const body = { slot: Number(slot), topic, ...(replaces ? { replaces: Number(replaces) } : {}) };
        void api.POST('/api/v1/learner/counselling/sessions/', { body }).then(({ error }) => {
          toast(error ? problem(error, 'Couldn’t book that time. Try again.') : replaces ? 'Session moved.' : 'Session booked. Your counselor will see your topic, not your grades.');
          void refresh();
        }, () => toast('Couldn’t book that time. Check your connection and try again.'));
      },
      cancel: (session) => {
        void api.DELETE('/api/v1/learner/counselling/sessions/{id}/', { params: { path: { id: Number(session) } } }).then(({ error }) => {
          toast(error ? problem(error, 'Couldn’t cancel the session. Try again.') : 'Session cancelled.');
          void refresh();
        }, () => toast('Couldn’t cancel the session. Check your connection and try again.'));
      },
    };
  }, [client]);
}
