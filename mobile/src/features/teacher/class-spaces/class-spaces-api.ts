/**
 * API hooks for the Teacher Class Spaces Manager (/teach/class-spaces):
 * - GET /api/v1/teacher/class-spaces/
 * - POST /api/v1/teacher/class-spaces/
 * - PATCH /api/v1/teacher/class-spaces/{id}/
 * - DELETE /api/v1/teacher/class-spaces/{id}/
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import { TEACHER_HOME_KEY } from '@/features/teacher/home/home-api';

const STALE_MS = 30_000;
export const TEACHER_CLASS_SPACES_KEY = ['teacher', 'class-spaces'] as const;

const problem = (error: unknown, fallback: string) => (error as { detail?: string } | undefined)?.detail ?? fallback;

export function useTeacherClassSpacesApi() {
  return useQuery({
    queryKey: TEACHER_CLASS_SPACES_KEY,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/teacher/class-spaces/');
      if (error || !data) throw new Error(problem(error, 'Could not load your class spaces.'));
      return data;
    },
    staleTime: STALE_MS,
  });
}

export function useCreateClassSpace() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (body: components['schemas']['NewTeacherClassSpace']) => {
      const { data, error } = await api.POST('/api/v1/teacher/class-spaces/', { body });
      if (error || !data) throw new Error(problem(error, 'Could not create that class space.'));
      return data;
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: TEACHER_CLASS_SPACES_KEY });
      void client.invalidateQueries({ queryKey: TEACHER_HOME_KEY });
    },
  });
}

export function useUpdateClassSpace() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      body,
    }: {
      id: number;
      body: components['schemas']['PatchTeacherClassSpace'];
    }) => {
      const { data, error } = await api.PATCH('/api/v1/teacher/class-spaces/{id}/', {
        params: { path: { id } },
        body,
      });
      if (error || !data) throw new Error(problem(error, 'Could not update that class space.'));
      return data;
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: TEACHER_CLASS_SPACES_KEY });
      void client.invalidateQueries({ queryKey: TEACHER_HOME_KEY });
    },
  });
}

export function useDeleteClassSpace() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const { error } = await api.DELETE('/api/v1/teacher/class-spaces/{id}/', {
        params: { path: { id } },
      });
      if (error) throw new Error(problem(error, 'Could not delete that class space.'));
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: TEACHER_CLASS_SPACES_KEY });
      void client.invalidateQueries({ queryKey: TEACHER_HOME_KEY });
    },
  });
}
