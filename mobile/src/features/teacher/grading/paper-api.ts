/** Marking a set past paper on the Go API: reading it, marking an answer against its guide, and sending the result. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { TEACHER_HOME_KEY } from '@/features/teacher/home/home-api';
import { api } from '@/lib/api/client';
import { useSubmit } from '@/lib/api/use-submit';

import { TEACHER_GRADING_KEY } from './grading-api';

const sheetKey = (submission: number) => ['teacher', 'paper-sheet', submission] as const;
const problem = (error: unknown, fallback: string) => new Error((error as { detail?: string } | undefined)?.detail ?? fallback);

export function usePaperSheet(submission: number) {
  return useQuery({
    queryKey: sheetKey(submission),
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/teacher/grading/submissions/{id}/paper/', { params: { path: { id: submission } } });
      if (error || !data) throw problem(error, 'Could not open this paper.');
      return data;
    },
  });
}

export function useMarkAnswer(submission: number) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ n, awards }: { n: number; awards: readonly number[] }) => {
      const { data, error } = await api.PUT('/api/v1/teacher/grading/submissions/{id}/paper/{n}/', { params: { path: { id: submission, n } }, body: { awards: [...awards] } });
      if (error || !data) throw problem(error, 'Could not save these marks. Try again.');
      return data;
    },
    onSuccess: (sheet) => client.setQueryData(sheetKey(submission), sheet),
  });
}

export interface SendResult {
  readonly feedback: string;
  readonly version: number;
  readonly reason: string;
}

export function useSendPaper(submission: number) {
  const client = useQueryClient();
  return useSubmit(
    async ({ feedback, version, reason }: SendResult, key) => {
      const { data, error } = await api.POST('/api/v1/teacher/grading/submissions/{id}/paper/send/', {
        params: { path: { id: submission }, header: { 'Idempotency-Key': key } },
        body: { feedback, version, ...(reason ? { reason } : {}) },
      });
      if (error || !data) throw problem(error, 'Could not send the result. Try again.');
      return data;
    },
    () => Promise.all([sheetKey(submission), TEACHER_GRADING_KEY, TEACHER_HOME_KEY, ['grades'], ['submissions']].map((queryKey) => client.invalidateQueries({ queryKey }))),
  );
}
