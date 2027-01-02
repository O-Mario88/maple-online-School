/**
 * API hooks for the Teacher Rapid Speed-Grader (/teach/grading):
 * - GET /api/v1/teacher/grading/?assignment={id}
 * - PUT /api/v1/teacher/grading/submissions/{id}/
 */
import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef } from 'react';

import { TEACHER_HOME_KEY } from '@/features/teacher/home/home-api';
import { rereadEvery, suggestionUse } from '@/features/teacher/marking/suggestion';
import { api } from '@/lib/api/client';
import { toast } from '@/lib/toast';
import type { components } from '@/lib/api/schema';

import type { KeptMark } from './grading-data';
import type { ReturnRequest } from './ReturnWork';

const STALE_MS = 30_000;
export const TEACHER_GRADING_KEY = ['teacher', 'grading'] as const;

const problem = (error: unknown, fallback: string) => (error as { detail?: string } | undefined)?.detail ?? fallback;

export function useTeacherGradingApi(assignmentId?: number) {
  const client = useQueryClient();
  // The page that opened on the work with most waiting already holds that work's page when it is then named.
  const opened = client.getQueryState<Page>([...TEACHER_GRADING_KEY, 'default']);
  const held = assignmentId !== undefined && opened?.data?.active_assignment?.id === assignmentId ? opened : undefined;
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
    initialData: held?.data,
    initialDataUpdatedAt: held?.dataUpdatedAt,
    refetchInterval: (q) => rereadEvery((q.state.data?.submissions ?? []).map((s) => s.suggestion)),
  });
}

type Page = components['schemas']['TeacherGradingPage'];

/**
 * Asks for a marking suggestion as the teacher opens a hand-in that has no mark, once for each. It is not part of
 * marking, so a refusal is kept quiet and the page goes on.
 */
export function useAskForSuggestion(page: Page | undefined) {
  const client = useQueryClient();
  const { mutate } = useMutation({
    mutationFn: async (submissionId: number) => {
      const { data } = await api.POST('/api/v1/teacher/grading/submissions/{id}/suggestion/', { params: { path: { id: submissionId } } });
      return data ?? null;
    },
    onSuccess: (suggestion, submissionId) => {
      if (!suggestion) return;
      client.setQueriesData<Page>({ queryKey: TEACHER_GRADING_KEY }, (read) =>
        read ? { ...read, submissions: read.submissions.map((s) => (s.id === submissionId ? { ...s, suggestion } : s)) } : read,
      );
    },
  });
  const asked = useRef(new Set<number>());
  return useCallback(
    (submissionId: number) => {
      const work = page?.assistant ? page.submissions.find((s) => s.id === submissionId) : undefined;
      if (!work || work.status !== 'needs_review' || work.suggestion || asked.current.has(submissionId)) return;
      asked.current.add(submissionId);
      mutate(submissionId);
    },
    [page, mutate],
  );
}

/** The suggestion the page last read for a hand-in with no mark yet, so the mark says what the teacher had before them. */
function suggestionRead(client: QueryClient, submissionId: number) {
  const read = client
    .getQueriesData<Page>({ queryKey: TEACHER_GRADING_KEY })
    .flatMap(([, page]) => page?.submissions ?? [])
    .find((s) => s.id === submissionId && s.status !== 'graded' && s.suggestion);
  return suggestionUse(read?.suggestion);
}

/** The version of the mark the page last read for a hand-in, so a page left open can't replace a newer mark. */
export function versionRead(client: QueryClient, submissionId: number): number | undefined {
  const versions = client
    .getQueriesData<Page>({ queryKey: TEACHER_GRADING_KEY })
    .flatMap(([, page]) => page?.submissions ?? [])
    .filter((s) => s.id === submissionId)
    .map((s) => s.version);
  return versions.length > 0 ? Math.max(...versions) : undefined;
}

function noteWork(client: QueryClient, submissionId: number, change: Partial<Page['submissions'][number]>): void {
  client.setQueriesData<Page>({ queryKey: TEACHER_GRADING_KEY }, (page) =>
    page ? { ...page, submissions: page.submissions.map((s) => (s.id === submissionId ? { ...s, ...change } : s)) } : page,
  );
}

/**
 * Notes the version just saved, so saving again before the page has read itself afresh is not taken for an old page. The
 * mark given ends the one kept.
 */
export function noteVersion(client: QueryClient, submissionId: number, version: number): void {
  noteWork(client, submissionId, { version, draft: null });
}

/** Keeps a mark the teacher hasn't finished. Only they see it. */
export function useKeepMark() {
  const client = useQueryClient();
  const { mutateAsync } = useMutation({
    mutationFn: async ({ submissionId, mark }: { submissionId: number; mark: KeptMark }) => {
      const { data, error } = await api.PUT('/api/v1/teacher/grading/submissions/{id}/draft/', {
        params: { path: { id: submissionId } },
        body: { score: mark.score, feedback: mark.feedback, rubric_scores: { ...mark.rubricScores }, quick_comments: [...mark.quickComments], reason: mark.reason, ready: false },
      });
      if (error || !data) throw new Error(problem(error, 'Your mark could not be kept. Check your connection.'));
      return data;
    },
    onSuccess: (draft, { submissionId }) => noteWork(client, submissionId, { draft }),
  });
  return useCallback(async (submissionId: number, mark: KeptMark) => void (await mutateAsync({ submissionId, mark })), [mutateAsync]);
}

/** Sends a hand-in back to its learner for changes, with no mark. */
export function useReturnWork() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ submissionId, note, handInBy }: ReturnRequest & { submissionId: number }) => {
      const { error } = await api.POST('/api/v1/teacher/grading/submissions/{id}/return/', {
        params: { path: { id: submissionId } },
        body: { note, hand_in_by: handInBy },
      });
      if (error) throw new Error(problem(error, 'Could not return this work. Try again.'));
    },
    onSuccess: () => Promise.all([client.invalidateQueries({ queryKey: TEACHER_GRADING_KEY }), client.invalidateQueries({ queryKey: TEACHER_HOME_KEY })]),
  });
}

/** Shares a classmate's review with the learner, or holds it back. */
export function useDecideReview() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, decision }: { id: number; decision: 'shared' | 'held' }) => {
      const { error } = await api.PUT('/api/v1/teacher/peer-reviews/{id}/decision/', { params: { path: { id } }, body: { decision } });
      if (error) throw new Error(problem(error, 'Could not save that. Try again.'));
    },
    onSuccess: () => client.invalidateQueries({ queryKey: TEACHER_GRADING_KEY }),
    onError: (e) => toast(e.message),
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
        body: { ...body, version: versionRead(client, submissionId), suggestion: suggestionRead(client, submissionId) },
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
