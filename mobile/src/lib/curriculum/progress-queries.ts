/**
 * The learner's progress and portfolio (GET /api/v1/learner/progress/, …/progress/subjects/{key}/ and
 * /api/v1/learner/portfolio/; docs/curriculum-cbc.md 7c). Read-only: the signed-in learner's own, or with a learner id
 * the progress of a learner the signed-in teacher or parent may read (GET /api/v1/learners/{id}/progress/…). They are
 * never kept fresh, so opening the Progress page reads them again after work done in a subject.
 */
import { keepPreviousData, useQueries, useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';

import type { LearnerPortfolio, LearnerProgress, SubjectProgressPage } from './progress';

type ApiError = components['schemas']['Error'] | undefined;

export const PROGRESS_KEY = ['learner', 'progress'] as const;

function fail(error: ApiError, fallback: string): never {
  throw new Error(error?.detail ?? fallback);
}

/** Every subject's four measures, what is still to do, feedback, recommendations and generic skills. */
export function useLearnerProgress(learnerId?: number) {
  return useQuery({
    queryKey: learnerId ? [...PROGRESS_KEY, 'of', learnerId] : PROGRESS_KEY,
    queryFn: async (): Promise<LearnerProgress> => {
      const { data, error } = learnerId
        ? await api.GET('/api/v1/learners/{id}/progress/', { params: { path: { id: learnerId } } })
        : await api.GET('/api/v1/learner/progress/');
      if (error || !data) fail(error, learnerId ? 'Could not load this learner’s progress.' : 'Could not load your progress.');
      return data;
    },
  });
}

/** One subject's topics and outcomes, each with its evidence and practice. */
export function useSubjectProgress(key: string | null) {
  return useQuery({
    queryKey: [...PROGRESS_KEY, 'subjects', key],
    enabled: key !== null,
    placeholderData: keepPreviousData,
    queryFn: () => subjectPage(key ?? ''),
  });
}

async function subjectPage(key: string, learnerId?: number): Promise<SubjectProgressPage> {
  const { data, error } = learnerId
    ? await api.GET('/api/v1/learners/{id}/progress/subjects/{key}/', { params: { path: { id: learnerId, key } } })
    : await api.GET('/api/v1/learner/progress/subjects/{key}/', { params: { path: { key } } });
  if (error || !data) fail(error, 'Could not load this subject.');
  return data;
}

/**
 * Several subjects' pages at once, sharing each one's cache with useSubjectProgress, read through `combine` (pages not
 * yet loaded are undefined). Pass a function that keeps its identity, so the result keeps its own while nothing loads.
 */
export function useSubjectsProgress<T>(
  keys: readonly string[],
  combine: (pages: readonly (SubjectProgressPage | undefined)[]) => T,
  learnerId?: number,
): T {
  const base = learnerId ? [...PROGRESS_KEY, 'of', learnerId] : PROGRESS_KEY;
  return useQueries({
    queries: keys.map((key) => ({ queryKey: [...base, 'subjects', key], queryFn: () => subjectPage(key, learnerId) })),
    combine: (results) => combine(results.map((r) => r.data)),
  });
}

/** The learner's own work, newest first. */
export function usePortfolio() {
  return useQuery({
    queryKey: [...PROGRESS_KEY, 'portfolio'],
    queryFn: async (): Promise<LearnerPortfolio> => {
      const { data, error } = await api.GET('/api/v1/learner/portfolio/');
      if (error || !data) fail(error, 'Could not load your portfolio.');
      return data;
    },
  });
}
