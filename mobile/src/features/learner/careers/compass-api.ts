/**
 * The learner's Career Compass (GET /api/v1/learner/careers/) and saving what they keep in it
 * (PUT /api/v1/learner/careers/mine/): their answers, saves, career steps and event sign-ups.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { api } from '@/lib/api/client';
import { latestSave } from '@/lib/api/latest-save';
import type { components } from '@/lib/api/schema';
import { toast } from '@/lib/toast';

import { eventsAnswered } from './saved';

type Compass = components['schemas']['CareerCompass'];
type Mine = components['schemas']['CompassMine'];

const COMPASS_KEY = ['learner', 'careers'] as const;
const STALE_MS = 60_000;
const SAVE_FAILED = 'Couldn’t save your Career Compass. Check your connection and try again.';

const problem = (error: unknown, fallback: string) => (error as { detail?: string } | undefined)?.detail ?? fallback;

export function useCareerCompass(enabled = true) {
  return useQuery({
    enabled,
    queryKey: COMPASS_KEY,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/learner/careers/');
      if (error || !data) throw new Error(problem(error, 'Could not load your Career Compass.'));
      return data;
    },
    staleTime: STALE_MS,
  });
}

/**
 * Saves the learner's whole Career Compass after each change: one save at a time, the newest change
 * following, so a quick run of taps never loses one. A failed save says so.
 */
export function useSaveCompass(): (mine: Mine) => void {
  const client = useQueryClient();
  return useMemo(
    () =>
      latestSave(
        async (body: Mine) => {
          const { data, error } = await api.PUT('/api/v1/learner/careers/mine/', { body }).catch(() => ({ data: undefined, error: undefined }));
          if (error || !data) {
            eventsAnswered(body.registrations, false);
            throw new Error(problem(error, SAVE_FAILED));
          }
          eventsAnswered(body.registrations, true);
          client.setQueryData<Compass>(COMPASS_KEY, (old) => (old ? { ...old, mine: data } : old));
        },
        (e) => toast(e instanceof Error ? e.message : SAVE_FAILED),
      ),
    [client],
  );
}
