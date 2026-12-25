/**
 * API hooks for the Teacher Rapid Speed-Grader (/teach/grading):
 * - GET /api/v1/teacher/grading/?assignment={id}
 * - PUT /api/v1/teacher/grading/submissions/{id}/
 */
import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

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

type Page = components['schemas']['TeacherGradingPage'];

/** The version of the mark the page last read for a hand-in, so a page left open can't replace a newer mark. */
export function versionRead(client: QueryClient, submissionId: number): number | undefined {
  const versions = client
    .getQueriesData<Page>({ queryKey: TEACHER_GRADING_KEY })
    .flatMap(([, page]) => page?.submissions ?? [])
    .filter((s) => s.id === submissionId)
    .map((s) => s.version);
  return versions.length > 0 ? Math.max(...versions) : undefined;
}

/** Notes the version just saved, so saving again before the page has read itself afresh is not taken for an old page. */
export function noteVersion(client: QueryClient, submissionId: number, version: number): void {
  client.setQueriesData<Page>({ queryKey: TEACHER_GRADING_KEY }, (page) =>
    page ? { ...page, submissions: page.submissions.map((s) => (s.id === submissionId ? { ...s, version } : s)) } : page,
  );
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
        body: { ...body, version: versionRead(client, submissionId) },
      });
      if (error || !data) throw new Error(problem(error, 'Could not save grade.'));
      return data;
    },
    onSuccess: (saved) => {
      noteVersion(client, saved.submission_id, saved.version);
      void client.invalidateQueries({ queryKey: TEACHER_GRADING_KEY });
      void client.invalidateQueries({ queryKey: TEACHER_HOME_KEY });
      void client.invalidateQueries({ queryKey: ['grades'] });
      void client.invalidateQueries({ queryKey: ['submissions'] });
    },
  });
}
