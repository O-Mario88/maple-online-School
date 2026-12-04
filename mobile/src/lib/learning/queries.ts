import { useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { useSubmit } from '@/lib/api/use-submit';

import type { Assessment, Grade, NewAssessment, Submission } from './types';

const KEYS = {
  assignments: ['assignments'] as const,
  submissions: ['submissions'] as const,
  grades: ['grades'] as const,
  practicePapers: ['practice-papers'] as const,
};

function fail(error: { detail?: string } | undefined, fallback: string): never {
  throw new Error(error?.detail ?? fallback);
}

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

export function useAssignment(id: number) {
  return useQuery({
    queryKey: [...KEYS.assignments, id],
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

export function useCreateAssignment() {
  const client = useQueryClient();
  return useSubmit(
    async (body: NewAssessment, key): Promise<Assessment> => {
      const { data, error } = await api.POST('/api/v1/assessments/assessment/', { params: { header: { 'Idempotency-Key': key } }, body });
      if (error || !data) fail(error, 'Could not create the assignment.');
      return data;
    },
    () => client.invalidateQueries({ queryKey: KEYS.assignments }),
  );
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

/** One practice paper with its questions; waits until there is a paper to open. */
export function usePracticePaper(id: number | null) {
  return useQuery({
    queryKey: [...KEYS.practicePapers, id],
    enabled: id !== null,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/learner/practice-papers/{id}/', { params: { path: { id: id ?? 0 } } });
      if (error || !data) fail(error, 'Could not load this practice paper.');
      return data;
    },
  });
}
