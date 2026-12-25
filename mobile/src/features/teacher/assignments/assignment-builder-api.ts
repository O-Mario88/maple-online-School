/**
 * Live Go API hooks for the Teacher Assignment & Rubric Builder (/teach/assignments/new): the classes the teacher can
 * set work for with the learners in each, and saving the work with its full builder_config (format, rubric, target
 * classes, attachments, settings).
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { TEACHER_GRADING_KEY } from '@/features/teacher/grading/grading-api';
import { TEACHER_HOME_KEY } from '@/features/teacher/home/home-api';
import { api } from '@/lib/api/client';
import { useSubmit } from '@/lib/api/use-submit';
import type { Assessment } from '@/lib/learning/types';

import type { AssignableClass, CreateAssignmentPayload } from './assignment-builder-data';

export type AssessmentWithConfig = Assessment & {
  builder_config?: Record<string, unknown>;
};

/** A saved piece of work; learnersReached is null for a draft. */
export interface SavedAssignment {
  readonly id: number;
  readonly learnersReached: number | null;
}

export const ASSIGNMENT_CLASSES_KEY = ['teacher', 'assignment-classes'] as const;

const problem = (error: unknown, fallback: string) => (error as { detail?: string } | undefined)?.detail ?? fallback;

export function useAssignmentClasses() {
  return useQuery({
    queryKey: ASSIGNMENT_CLASSES_KEY,
    queryFn: async (): Promise<AssignableClass[]> => {
      const { data, error } = await api.GET('/api/v1/teacher/assignment-classes/');
      if (error || !data) throw new Error(problem(error, 'Could not load your classes.'));
      return data.results.map((c) => ({ kind: c.kind, id: c.id, title: c.title, detail: c.detail, learnerIds: c.learner_ids }));
    },
  });
}

/** Saves one piece of work per press, however fast the button is pressed twice. */
export function usePublishTeacherAssignment() {
  const client = useQueryClient();
  return useSubmit(
    async (body: CreateAssignmentPayload, key): Promise<SavedAssignment> => {
      const { curriculum, rubric, ...rest } = body.builder_config;
      const { data, error } = await api.POST('/api/v1/assessments/assessment/', {
        params: { header: { 'Idempotency-Key': key } },
        body: {
          ...body,
          builder_config: {
            ...rest,
            class_ids: [...rest.class_ids],
            school_class_ids: [...rest.school_class_ids],
            rubric: rubric.map((r) => ({ ...r })),
            ...(curriculum ? { curriculum: { ...curriculum, outcome_ids: [...curriculum.outcome_ids] } } : {}),
          },
        },
      });
      if (error || !data) throw new Error(problem(error, 'Could not save assignment.'));
      return { id: data.id, learnersReached: data.learners_reached ?? null };
    },
    () =>
      Promise.all([
        client.invalidateQueries({ queryKey: ['assignments'] }),
        client.invalidateQueries({ queryKey: TEACHER_GRADING_KEY }),
        client.invalidateQueries({ queryKey: TEACHER_HOME_KEY }),
      ]),
  );
}
