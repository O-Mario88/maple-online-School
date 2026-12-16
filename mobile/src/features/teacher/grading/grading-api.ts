/**
 * API hooks for the Teacher Rapid Speed-Grader (/teach/grading):
 * - GET /api/v1/teacher/grading/?assignment={id}
 * - PUT /api/v1/teacher/grading/submissions/{id}/
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import { TEACHER_HOME_KEY } from '@/features/teacher/home/home-api';

const STALE_MS = 30_000;
export const TEACHER_GRADING_KEY = ['teacher', 'grading'] as const;

const problem = (error: unknown, fallback: string) => (error as { detail?: string } | undefined)?.detail ?? fallback;

export function useTeacherGradingApi(assignmentId?: number) {
  return useQuery({
    queryKey: [...TEACHER_GRADING_KEY, assignmentId ?? 'default'],
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/teacher/grading/', {
        params: assignmentId ? { query: { assignment: assignmentId } } : undefined,
      });
      if (error || !data) throw new Error(problem(error, 'Could not load marking queue.'));
      return data;
    },
    staleTime: STALE_MS,
  });
}

export function useSaveTeacherGrade() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({
      submissionId,
      body,
    }: {
      submissionId: number;
      body: components['schemas']['SaveTeacherGrade'];
    }) => {
      const { data, error } = await api.PUT('/api/v1/teacher/grading/submissions/{id}/', {
        params: { path: { id: submissionId } },
        body,
      });
      if (error || !data) throw new Error(problem(error, 'Could not save grade.'));
      return data;
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: TEACHER_GRADING_KEY });
      void client.invalidateQueries({ queryKey: TEACHER_HOME_KEY });
      void client.invalidateQueries({ queryKey: ['grades'] });
      void client.invalidateQueries({ queryKey: ['submissions'] });
    },
  });
}
