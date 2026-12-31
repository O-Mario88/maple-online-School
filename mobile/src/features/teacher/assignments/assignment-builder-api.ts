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

import type { AssignableClass, AssignmentAttachment, CreateAssignmentPayload } from './assignment-builder-data';
import type { EndAssignment } from './EndWork';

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

/** What the teacher can attach: their own files first, then the library's for the class and subject chosen. */
export function useAttachable(level: number | null, subject: number | null, enabled: boolean) {
  return useQuery({
    queryKey: ['teacher', 'attachable', level, subject],
    enabled,
    placeholderData: (before: AssignmentAttachment[] | undefined) => before,
    queryFn: async (): Promise<AssignmentAttachment[]> => {
      const query = { ...(level ? { class_level: level } : {}), ...(subject ? { subject } : {}) };
      const { data, error } = await api.GET('/api/v1/assessments/attachments/', { params: { query } });
      if (error || !data) throw new Error(problem(error, 'Could not load your library.'));
      return data.results.map(({ item, name, meta }) => ({ item, name, meta }));
    },
  });
}

function bodyOf(work: CreateAssignmentPayload) {
  const { curriculum, rubric, ...rest } = work.builder_config;
  return {
    ...work,
    builder_config: {
      ...rest,
      class_ids: [...rest.class_ids],
      school_class_ids: [...rest.school_class_ids],
      rubric: rubric.map((r) => ({ ...r })),
      attachments: rest.attachments.map((a) => ({ ...a })),
      ...(curriculum ? { curriculum: { ...curriculum, outcome_ids: [...curriculum.outcome_ids] } } : {}),
    },
  };
}

/** Every page that lists the teacher's work reads it again. */
const useWorkChanged = () => {
  const client = useQueryClient();
  return () => Promise.all([['assignments'], TEACHER_GRADING_KEY, TEACHER_HOME_KEY].map((queryKey) => client.invalidateQueries({ queryKey })));
};

/** Saves one piece of work per press, however fast the button is pressed twice; with an id, over the work it names. */
export function useSaveTeacherAssignment() {
  return useSubmit(async ({ work, id }: { work: CreateAssignmentPayload; id?: number }, key): Promise<SavedAssignment> => {
    const body = bodyOf(work);
    const { data, error } = id
      ? await api.PATCH('/api/v1/assessments/assessment/{id}/', { params: { path: { id } }, body })
      : await api.POST('/api/v1/assessments/assessment/', { params: { header: { 'Idempotency-Key': key } }, body });
    if (error || !data) throw new Error(problem(error, 'Could not save assignment.'));
    return { id: data.id, learnersReached: data.learners_reached ?? null };
  }, useWorkChanged());
}

/** Taking set work back, and throwing a draft away. Each rejects with the server's reason. */
export function useEndAssignment(): EndAssignment {
  const changed = useWorkChanged();
  return {
    withdraw: async (id, reason) => {
      const { error } = await api.POST('/api/v1/assessments/assessment/{id}/withdraw/', { params: { path: { id } }, body: { reason } });
      if (error) throw new Error(problem(error, 'Could not withdraw this assignment. Try again.'));
      await changed();
    },
    remove: async (id) => {
      const { error } = await api.DELETE('/api/v1/assessments/assessment/{id}/', { params: { path: { id } } });
      if (error) throw new Error(problem(error, 'Could not delete this draft. Try again.'));
      await changed();
    },
  };
}
