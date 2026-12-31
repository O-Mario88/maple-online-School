/**
 * The exercises a teacher (or a platform admin, for Maple's own) writes (/api/v1/activities/exercises/…,
 * docs/curriculum-cbc.md phase 5d). Saving or archiving one refreshes the teacher's list in Marking.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';

import type { ExerciseInput, ExercisePlaces, ExerciseRow, StaffExercise } from './exercise-form';

type ApiError = components['schemas']['Error'] | undefined;

const KEY = ['teacher', 'exercises'] as const;

function fail(error: ApiError, fallback: string): never {
  throw new Error(error?.detail ?? fallback);
}

/** The exercises the signed-in teacher or admin writes, with how learners use them. */
export function useStaffExercises() {
  return useQuery({
    queryKey: [...KEY, 'list'],
    queryFn: async (): Promise<ExerciseRow[]> => {
      const { data, error } = await api.GET('/api/v1/activities/exercises/');
      if (error || !data) fail(error, 'Could not load your exercises.');
      return data.results;
    },
  });
}

export function useStaffExercise(id: number | null) {
  return useQuery({
    queryKey: [...KEY, 'one', id],
    enabled: id !== null,
    queryFn: async (): Promise<StaffExercise> => {
      const { data, error } = await api.GET('/api/v1/activities/exercises/{id}/', { params: { path: { id: id ?? 0 } } });
      if (error || !data) fail(error, 'Could not load this exercise.');
      return data;
    },
  });
}

/** Where an exercise of a class and subject can go, and which of those places have one. */
export function useExercisePlaces(classLevel: number | null, subject: number | null) {
  return useQuery({
    queryKey: [...KEY, 'places', classLevel, subject],
    enabled: classLevel !== null && subject !== null,
    queryFn: async (): Promise<ExercisePlaces> => {
      const { data, error } = await api.GET('/api/v1/activities/exercises/places/', { params: { query: { class_level_id: classLevel ?? 0, subject_id: subject ?? 0 } } });
      if (error || !data) fail(error, 'Could not load the lessons and sub-topics.');
      return data;
    },
  });
}

/** Writing a new exercise, rewriting one nobody has tried, and archiving it. */
export function useExerciseWriting() {
  const client = useQueryClient();
  const settle = (e: StaffExercise) => {
    client.setQueryData([...KEY, 'one', e.id], e);
    return Promise.all(['list', 'places'].map((part) => client.invalidateQueries({ queryKey: [...KEY, part] })));
  };
  const save = useMutation({
    mutationFn: async ({ id, body }: { id: number | null; body: ExerciseInput }): Promise<StaffExercise> => {
      const { data, error } =
        id === null
          ? await api.POST('/api/v1/activities/exercises/', { body })
          : await api.PUT('/api/v1/activities/exercises/{id}/', { params: { path: { id } }, body });
      if (error || !data) fail(error, 'Could not save the exercise.');
      return data;
    },
    onSuccess: settle,
  });
  const archive = useMutation({
    mutationFn: async (id: number): Promise<StaffExercise> => {
      const { data, error } = await api.POST('/api/v1/activities/exercises/{id}/archive/', { params: { path: { id } } });
      if (error || !data) fail(error, 'Could not archive the exercise.');
      return data;
    },
    onSuccess: settle,
  });
  return { save, archive };
}
