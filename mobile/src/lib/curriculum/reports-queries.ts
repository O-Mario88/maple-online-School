/**
 * A parent's report of each approved child's progress (GET /api/v1/parent/progress/) and a teacher's next steps for a
 * class (GET /api/v1/teacher/classes/{id}/support/); docs/curriculum-cbc.md 7d. Both are read-only and read again each
 * time the page opens.
 */
import { useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';

import type { ClassSupport, ParentProgress } from './reports';

type ApiError = components['schemas']['Error'] | undefined;

function fail(error: ApiError, fallback: string): never {
  throw new Error(error?.detail ?? fallback);
}

/** Each approved child's progress, for a signed-in parent. */
export function useParentProgress(enabled: boolean) {
  return useQuery({
    queryKey: ['parent', 'progress'],
    enabled,
    queryFn: async (): Promise<ParentProgress> => {
      const { data, error } = await api.GET('/api/v1/parent/progress/');
      if (error || !data) fail(error, 'Could not load your children’s progress.');
      return data;
    },
  });
}

/** A class's outcomes with the learners to support, and its incomplete activities; 0 reads nothing. */
export function useClassSupport(classId: number) {
  return useQuery({
    queryKey: ['teacher', 'class-support', classId],
    enabled: classId > 0,
    queryFn: async (): Promise<ClassSupport> => {
      const { data, error } = await api.GET('/api/v1/teacher/classes/{id}/support/', { params: { path: { id: classId } } });
      if (error || !data) fail(error, 'Could not load this class’s next steps.');
      return data;
    },
  });
}
