/**
 * API hooks for the teacher's home (/): GET /api/v1/teacher/home/ (optionally filtered by a
 * Kampala calendar date for the schedule stepper) and POST /api/v1/teacher/home/intervene/.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api/client';

const STALE_MS = 30_000;
export const TEACHER_HOME_KEY = ['teacher', 'home'] as const;

const problem = (error: unknown, fallback: string) => (error as { detail?: string } | undefined)?.detail ?? fallback;

export function useTeacherHome(dateISO?: string) {
  return useQuery({
    queryKey: [...TEACHER_HOME_KEY, dateISO ?? 'today'],
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/teacher/home/', {
        params: dateISO ? { query: { date: dateISO } } : undefined,
      });
      if (error || !data) throw new Error(problem(error, 'Could not load your teacher home.'));
      return data;
    },
    staleTime: STALE_MS,
  });
}

export function useInterveneTeacherHome() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: { classId: number; studentId: number; note?: string }) => {
      const { data, error } = await api.POST('/api/v1/teacher/home/intervene/', {
        body: { class_id: input.classId, student_id: input.studentId, note: input.note },
      });
      if (error || !data) throw new Error(problem(error, 'Could not send the support pack. Please try again.'));
      return data;
    },
    onSuccess: () => client.invalidateQueries({ queryKey: TEACHER_HOME_KEY }),
  });
}
