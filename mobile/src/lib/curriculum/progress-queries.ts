/**
 * The learner's progress and portfolio (GET /api/v1/learner/progress/, …/progress/subjects/{key}/ and
 * /api/v1/learner/portfolio/; docs/curriculum-cbc.md 7c). Read-only and always the signed-in learner's own. They are
 * never kept fresh, so opening the Progress page reads them again after work done in a subject.
 */
import { keepPreviousData, useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';

import type { LearnerPortfolio, LearnerProgress, SubjectProgressPage } from './progress';

type ApiError = components['schemas']['Error'] | undefined;

export const PROGRESS_KEY = ['learner', 'progress'] as const;

function fail(error: ApiError, fallback: string): never {
  throw new Error(error?.detail ?? fallback);
}

/** Every subject's four measures, what is still to do, feedback, recommendations and generic skills. */
export function useLearnerProgress() {
  return useQuery({
    queryKey: PROGRESS_KEY,
    queryFn: async (): Promise<LearnerProgress> => {
      const { data, error } = await api.GET('/api/v1/learner/progress/');
      if (error || !data) fail(error, 'Could not load your progress.');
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
    queryFn: async (): Promise<SubjectProgressPage> => {
      const { data, error } = await api.GET('/api/v1/learner/progress/subjects/{key}/', { params: { path: { key: key ?? '' } } });
      if (error || !data) fail(error, 'Could not load this subject.');
      return data;
    },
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
