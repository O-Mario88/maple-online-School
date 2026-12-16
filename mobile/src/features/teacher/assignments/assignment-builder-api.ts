/**
 * Live Go backend API hook for the Teacher Assignment & Rubric Builder (/teach/assignments/new).
 * Sends full builder_config (format, rubric, target classes, attachments, settings) to
 * POST /api/v1/assessments/assessment/ and invalidates assignments, marking, and teacher home caches.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { TEACHER_GRADING_KEY } from '@/features/teacher/grading/grading-api';
import { TEACHER_HOME_KEY } from '@/features/teacher/home/home-api';
import { API_URL, session } from '@/lib/api/client';
import type { Assessment } from '@/lib/learning/types';

import type { CreateAssignmentPayload } from './assignment-builder-data';

export type AssessmentWithConfig = Assessment & {
  builder_config?: Record<string, unknown>;
};

export function usePublishTeacherAssignment() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (body: CreateAssignmentPayload): Promise<AssessmentWithConfig> => {
      const key = `assign-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/assessments/assessment/`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Idempotency-Key': key,
          },
          body: JSON.stringify(body),
        }),
      );
      const data = (await res.json().catch(() => null)) as (AssessmentWithConfig & { detail?: string }) | null;
      if (!res.ok || !data) {
        throw new Error(data?.detail ?? 'Could not save assignment.');
      }
      return data;
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['assignments'] });
      void client.invalidateQueries({ queryKey: TEACHER_GRADING_KEY });
      void client.invalidateQueries({ queryKey: TEACHER_HOME_KEY });
    },
  });
}
