/**
 * Curriculum coverage's data (/api/v1/curriculum/coverage/…, platform admins). The matrix is computed by the server
 * when asked, so a review saved on Curriculum review shows here on the next read; marking a kind not applicable
 * returns the subject's matrix as it now stands.
 */
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import type { ClassCoverage, CoverageCentre, CoverageExemptionInput, SubjectCoverage } from '@/lib/curriculum/coverage';

type ApiError = components['schemas']['Error'] | undefined;

export const COVERAGE_KEY = ['curriculum', 'coverage'] as const;

function fail(error: ApiError, fallback: string): never {
  throw new Error(error?.detail ?? fallback);
}

/** The Coverage Centre: every class Maple teaches, its topics and outcomes covered, and the gaps by kind. */
export function useCoverageCentre() {
  return useQuery({
    queryKey: [...COVERAGE_KEY, 'centre'],
    queryFn: async (): Promise<CoverageCentre> => {
      const { data, error } = await api.GET('/api/v1/curriculum/coverage/');
      if (error || !data) fail(error, 'Could not load the Coverage Centre.');
      return data;
    },
  });
}

/** A class's subjects and how much of each Maple covers. */
export function useClassCoverage(classId: number | null) {
  return useQuery({
    queryKey: [...COVERAGE_KEY, 'class', classId],
    enabled: classId !== null,
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<ClassCoverage> => {
      const { data, error } = await api.GET('/api/v1/curriculum/coverage/classes/{class}/', { params: { path: { class: classId ?? 0 } } });
      if (error || !data) fail(error, 'Could not load the class’s coverage.');
      return data;
    },
  });
}

/** One subject of a class as a matrix of topics by kind of resource, with each topic's outcomes. */
export function useSubjectCoverage(classId: number | null, subjectId: number | null) {
  return useQuery({
    queryKey: [...COVERAGE_KEY, 'subject', classId, subjectId],
    enabled: classId !== null && subjectId !== null,
    queryFn: async (): Promise<SubjectCoverage> => {
      const { data, error } = await api.GET('/api/v1/curriculum/coverage/classes/{class}/subjects/{subject}/', {
        params: { path: { class: classId ?? 0, subject: subjectId ?? 0 } },
      });
      if (error || !data) fail(error, 'Could not load the subject’s coverage.');
      return data;
    },
  });
}

/** Marking a kind not applicable and undoing it, for one class's subject. */
export function useExemptions(classId: number, subjectId: number) {
  const client = useQueryClient();
  const settle = (matrix: SubjectCoverage) => {
    client.setQueryData([...COVERAGE_KEY, 'subject', classId, subjectId], matrix);
    return Promise.all([
      client.invalidateQueries({ queryKey: [...COVERAGE_KEY, 'class', classId] }),
      client.invalidateQueries({ queryKey: [...COVERAGE_KEY, 'centre'] }),
    ]);
  };
  const exempt = useMutation({
    mutationFn: async (body: CoverageExemptionInput): Promise<SubjectCoverage> => {
      const { data, error } = await api.POST('/api/v1/curriculum/coverage/exemptions/', { body });
      if (error || !data) fail(error, 'Could not mark it not applicable.');
      return data;
    },
    onSuccess: settle,
  });
  const restore = useMutation({
    mutationFn: async (id: number): Promise<SubjectCoverage> => {
      const { data, error } = await api.DELETE('/api/v1/curriculum/coverage/exemptions/{id}/', { params: { path: { id } } });
      if (error || !data) fail(error, 'Could not make it apply again.');
      return data;
    },
    onSuccess: settle,
  });
  return { exempt, restore };
}
