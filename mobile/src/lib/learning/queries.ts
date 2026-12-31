import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { apiLink } from '@/lib/api/api-url';
import { API_URL, api } from '@/lib/api/client';
import { useSubmit } from '@/lib/api/use-submit';

import type { Assessment, Grade, Submission } from './types';

const KEYS = {
  assignments: ['assignments'] as const,
  submissions: ['submissions'] as const,
  grades: ['grades'] as const,
  practicePapers: ['practice-papers'] as const,
  practiceRecord: ['practice-record'] as const,
  schoolPapers: ['school-papers'] as const,
};

function fail(error: { detail?: string } | undefined, fallback: string): never {
  throw new Error(error?.detail ?? fallback);
}

/** Maple's answer that a paper needs a plan: the learner's month of free papers is used up. */
export class PlanNeeded extends Error {}
const PLAN_NEEDED_STATUS = 402;

export function useAssignments() {
  return useQuery({
    queryKey: KEYS.assignments,
    queryFn: async (): Promise<Assessment[]> => {
      const { data, error } = await api.GET('/api/v1/assessments/assessment/');
      if (error || !data) fail(error, 'Could not load assignments.');
      return data.results;
    },
  });
}

/** The work the signed-in teacher set themselves (their Assignments page), not every colleague's in the school. */
export function useMyAssignments() {
  return useQuery({
    queryKey: [...KEYS.assignments, 'mine'],
    queryFn: async (): Promise<Assessment[]> => {
      const { data, error } = await api.GET('/api/v1/assessments/assessment/', { params: { query: { mine: '1' } } });
      if (error || !data) fail(error, 'Could not load your assignments.');
      return data.results;
    },
  });
}

export const assignmentKey = (id: number) => [...KEYS.assignments, id] as const;

export function useAssignment(id: number) {
  return useQuery({
    queryKey: assignmentKey(id),
    enabled: Number.isInteger(id) && id > 0,
    queryFn: async (): Promise<Assessment> => {
      const { data, error } = await api.GET('/api/v1/assessments/assessment/{id}/', { params: { path: { id } } });
      if (error || !data) fail(error, 'Could not load this assignment.');
      return data;
    },
  });
}

export function useSubmissions() {
  return useQuery({
    queryKey: KEYS.submissions,
    queryFn: async (): Promise<Submission[]> => {
      const { data, error } = await api.GET('/api/v1/assessments/submission/');
      if (error || !data) fail(error, 'Could not load submissions.');
      return data.results;
    },
  });
}

export function useGrades(student?: number) {
  return useQuery({
    queryKey: [...KEYS.grades, student ?? 'all'],
    queryFn: async (): Promise<Grade[]> => {
      const { data, error } = await api.GET('/api/v1/grading/records/', {
        params: { query: student ? { student } : {} },
      });
      if (error || !data) fail(error, 'Could not load grades.');
      return data.results;
    },
  });
}

export function useSubmitWork() {
  const client = useQueryClient();
  return useSubmit(
    async (input: { assessment: number; answer: string }, key): Promise<Submission> => {
      const { data, error } = await api.POST('/api/v1/assessments/submission/', {
        params: { header: { 'Idempotency-Key': key } },
        body: { assessment: input.assessment, answers_data: { essay: input.answer } },
      });
      if (error || !data) fail(error, 'Could not submit your work.');
      return data;
    },
    () => client.invalidateQueries({ queryKey: KEYS.submissions }),
  );
}

export function useGradeSubmission() {
  const client = useQueryClient();
  return useSubmit(
    async (input: { submission: number; score: string; feedback: string }, key): Promise<Grade> => {
      const { data, error } = await api.POST('/api/v1/grading/records/', {
        params: { header: { 'Idempotency-Key': key } },
        body: { submission: input.submission, score: input.score, teacher_feedback: input.feedback },
      });
      if (error || !data) fail(error, 'Could not save the grade.');
      return data;
    },
    () => {
      client.invalidateQueries({ queryKey: KEYS.grades });
      client.invalidateQueries({ queryKey: KEYS.submissions });
    },
  );
}

/** The practice papers the exam simulator offers, newest first. */
export function usePracticePapers() {
  return useQuery({
    queryKey: KEYS.practicePapers,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/learner/practice-papers/');
      if (error || !data) fail(error, 'Could not load the practice papers.');
      return data.papers;
    },
  });
}

/** The past papers the learner's teachers uploaded for their class, to read. */
export function useSchoolPapers() {
  return useQuery({
    queryKey: KEYS.schoolPapers,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/learner/school-papers/');
      if (error || !data) fail(error, 'Could not load the papers your teachers added.');
      return data.results;
    },
  });
}

/** The address of an uploaded paper's file, good for a short while. */
export async function schoolPaperLink(id: number): Promise<string> {
  const { data, error } = await api.POST('/api/v1/learner/school-papers/{id}/open/', { params: { path: { id } } });
  if (error || !data) fail(error, 'Could not open that paper.');
  return apiLink(data.url, API_URL);
}

export function useSaveSchoolPaper() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, on }: { id: number; on: boolean }) => {
      const path = { id };
      const { error } = on
        ? await api.PUT('/api/v1/learner/school-papers/{id}/saved/', { params: { path } })
        : await api.DELETE('/api/v1/learner/school-papers/{id}/saved/', { params: { path } });
      if (error) fail(error, on ? 'Could not save this paper.' : 'Could not remove this paper from your saved papers.');
    },
    onSuccess: () => client.invalidateQueries({ queryKey: KEYS.schoolPapers }),
  });
}

/** One practice paper with its questions; waits until there is a paper to open. */
export function usePracticePaper(id: number | null) {
  return useQuery({
    queryKey: [...KEYS.practicePapers, id],
    enabled: id !== null,
    queryFn: async () => {
      const { data, error, response } = await api.GET('/api/v1/learner/practice-papers/{id}/', { params: { path: { id: id ?? 0 } } });
      if (response.status === PLAN_NEEDED_STATUS) throw new PlanNeeded(error?.detail ?? 'Choose a plan to open this paper.');
      if (error || !data) fail(error, 'Could not load this practice paper.');
      return data;
    },
  });
}

/** The learner's own Past Papers record: saved papers, attempts and the average of their latest papers. */
export function usePracticeRecord() {
  return useQuery({
    queryKey: KEYS.practiceRecord,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/learner/practice-record/');
      if (error || !data) fail(error, 'Could not load your practice record.');
      return data;
    },
  });
}

/** Save a practice paper to the learner's list, or take it off. */
export function useSavePracticePaper() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, on }: { id: number; on: boolean }) => {
      const path = { id };
      const { error } = on
        ? await api.PUT('/api/v1/learner/practice-papers/{id}/save/', { params: { path } })
        : await api.DELETE('/api/v1/learner/practice-papers/{id}/save/', { params: { path } });
      if (error) fail(error, on ? 'Could not save this paper.' : 'Could not remove this paper from your saved papers.');
    },
    onSuccess: () => {
      client.invalidateQueries({ queryKey: KEYS.practicePapers });
      client.invalidateQueries({ queryKey: KEYS.practiceRecord });
    },
  });
}

/**
 * Keeps an attempt at a practice paper: the checked answers by question number, submitted or left part-way.
 * A plain function rather than a mutation hook, so it still runs as the exam closes; it throws on failure.
 */
/** Where the learner was in a sitting they left part-way: the open question, the flags and the time left. */
export interface SittingPlace {
  current?: number;
  flagged?: readonly number[];
  seconds_left?: number;
}

/** Has the server mark one answer on a practice paper and send the question's solution; throws when it could not. */
export function useAnswerPracticeQuestion() {
  return useCallback(async ({ id, n, answer, mode }: { id: number; n: number; answer: number | string; mode: 'practice' | 'mock' }) => {
    const { data, error } = await api.POST('/api/v1/learner/practice-papers/{id}/answers/', { params: { path: { id } }, body: { n, ...(typeof answer === 'string' ? { text: answer } : { option: answer }), mode } });
    if (error || !data) fail(error, 'Could not mark this answer.');
    return data;
  }, []);
}

/** Keeps the open question and the flags of the sitting under way, so a page opened again has them. */
export function useKeepSittingPlace() {
  return useCallback(async ({ id, flagged, ...rest }: { id: number } & SittingPlace) => {
    const { error } = await api.PUT('/api/v1/learner/practice-papers/{id}/place/', { params: { path: { id } }, body: { ...rest, flagged: [...(flagged ?? [])] } });
    if (error) fail(error, 'Could not keep your flags.');
  }, []);
}

/** A sitting the learner finished, or one on a paper Maple has withdrawn, with their answers and the open solutions. */
export function usePracticeSitting(paper: number, attempt: number) {
  return useQuery({
    queryKey: [...KEYS.practicePapers, paper, 'attempt', attempt],
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/learner/practice-papers/{id}/attempts/{attempt}/', { params: { path: { id: paper, attempt } } });
      if (error || !data) fail(error, 'Could not open this paper again.');
      return data;
    },
  });
}

/** Starts a timed mock of a paper, or reads the clock of the one under way: the seconds left on the server's clock. */
export function useStartMock() {
  return useMutation({
    mutationFn: async (id: number): Promise<number> => {
      const { data, error } = await api.POST('/api/v1/learner/practice-papers/{id}/mock/', { params: { path: { id } } });
      if (error || !data) fail(error as { detail?: string } | undefined, 'Could not start the timed mock.');
      return data.seconds_left;
    },
  });
}

export function useRecordPracticeAttempt() {
  const client = useQueryClient();
  return useCallback(
    async ({ id, answers, flagged, ...rest }: { id: number; answers: Readonly<Record<number, number | string>>; completed: boolean; mode: 'practice' | 'mock' } & SittingPlace) => {
      const all = Object.entries(answers);
      const chosen = Object.fromEntries(all.filter((a): a is [string, number] => typeof a[1] === 'number'));
      const written = Object.fromEntries(all.filter((a): a is [string, string] => typeof a[1] === 'string'));
      const body = { answers: chosen, written, ...rest, ...(flagged ? { flagged: [...flagged] } : {}) };
      const { data, error } = await api.POST('/api/v1/learner/practice-papers/{id}/attempts/', { params: { path: { id } }, body });
      if (error || !data) fail(error, 'Could not keep this attempt.');
      // The paper carries the sitting to pick up, so it is read again.
      await Promise.all([client.invalidateQueries({ queryKey: KEYS.practiceRecord }), client.invalidateQueries({ queryKey: KEYS.practicePapers })]);
      return data;
    },
    [client],
  );
}
