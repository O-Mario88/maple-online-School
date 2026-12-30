import { useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';

import { type ApiWork, homeWork, workFromApi, type WorkRow } from './work-data';

const WORK_KEY = ['learner', 'work'] as const;

async function loadWork(): Promise<readonly ApiWork[]> {
  const { data, error } = await api.GET('/api/v1/learner/work/');
  if (error || !data) throw new Error('Could not load your assignments.');
  return data.results;
}

const toRows = (work: readonly ApiWork[]): WorkRow[] => workFromApi(work);

/** The learner's Assignments list (GET /api/v1/learner/work/) as the design's rows. */
export function useLearnerWork() {
  return useQuery({ queryKey: WORK_KEY, queryFn: loadWork, select: toRows });
}

/** The same list for the learner's home, which shows the first few. */
export function useHomeWork() {
  return useQuery({ queryKey: WORK_KEY, queryFn: loadWork, select: homeWork });
}
