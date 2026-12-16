/**
 * The content development queue's data (/api/v1/curriculum/content-…, docs/curriculum-cbc.md 7b). Platform admins read
 * a class's gaps, the teachers Maple approved for a subject and every task, and assign or cancel; a teacher reads the
 * tasks asked of them, answers one with a library item or declines it. Every change refreshes the queue, the coverage
 * matrix and the library, since a task follows its item's academic review.
 */
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';

import type { BookKind, BookPlan, BookPlanSummary } from './books';
import type { ContentQueue, ContentTask, ContentTaskInput, ContentTeacher } from './content';

type ApiError = components['schemas']['Error'] | undefined;

export const CONTENT_KEY = ['curriculum', 'content'] as const;

function fail(error: ApiError, fallback: string): never {
  throw new Error(error?.detail ?? fallback);
}

/** A class's gaps, subject by subject (platform admins). */
export function useContentQueue(classId: number | null) {
  return useQuery({
    queryKey: [...CONTENT_KEY, 'queue', classId],
    enabled: classId !== null,
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<ContentQueue> => {
      const { data, error } = await api.GET('/api/v1/curriculum/content-queue/classes/{class}/', { params: { path: { class: classId ?? 0 } } });
      if (error || !data) fail(error, 'Could not load the gaps.');
      return data;
    },
  });
}

/** A class's tasks for a platform admin, or (with no class) the tasks asked of the signed-in teacher. */
export function useContentTasks(classId: number | null, enabled = true) {
  return useQuery({
    queryKey: [...CONTENT_KEY, 'tasks', classId],
    enabled,
    queryFn: async (): Promise<ContentTask[]> => {
      const { data, error } = await api.GET('/api/v1/curriculum/content-tasks/', { params: { query: classId ? { class_level_id: classId } : {} } });
      if (error || !data) fail(error, 'Could not load the tasks.');
      return data.results;
    },
  });
}

/** The teachers Maple approved for a class's subject (platform admins). */
export function useQualifiedTeachers(classId: number, subjectId: number) {
  return useQuery({
    queryKey: [...CONTENT_KEY, 'teachers', classId, subjectId],
    queryFn: async (): Promise<ContentTeacher[]> => {
      const { data, error } = await api.GET('/api/v1/curriculum/content-tasks/teachers/', {
        params: { query: { class_level_id: classId, subject_id: subjectId } },
      });
      if (error || !data) fail(error, 'Could not load the teachers.');
      return data.results;
    },
  });
}

function useSettle() {
  const client = useQueryClient();
  return () =>
    Promise.all([
      client.invalidateQueries({ queryKey: CONTENT_KEY }),
      client.invalidateQueries({ queryKey: ['curriculum', 'coverage'] }),
      client.invalidateQueries({ queryKey: ['library'] }),
    ]);
}

/** Assigning a gap to a teacher (platform admins). */
export function useAssignTask() {
  const settle = useSettle();
  return useMutation({
    mutationFn: async (body: ContentTaskInput): Promise<ContentTask> => {
      const { data, error } = await api.POST('/api/v1/curriculum/content-tasks/', { body });
      if (error || !data) fail(error, 'Could not assign the task.');
      return data;
    },
    onSuccess: settle,
  });
}

/** Cancelling a task (platform admins) or declining one (its teacher), with the reason. */
export function useCloseTask(how: 'cancel' | 'decline') {
  const settle = useSettle();
  return useMutation({
    mutationFn: async ({ id, reason }: { id: number; reason: string }): Promise<ContentTask> => {
      const path = how === 'cancel' ? '/api/v1/curriculum/content-tasks/{id}/cancel/' : '/api/v1/curriculum/content-tasks/{id}/decline/';
      const { data, error } = await api.POST(path, { params: { path: { id } }, body: { reason } });
      if (error || !data) fail(error, how === 'cancel' ? 'Could not cancel the task.' : 'Could not decline the task.');
      return data;
    },
    onSuccess: settle,
  });
}

/** A teacher answers their task with one of their library items. */
export function useAnswerTask() {
  const settle = useSettle();
  return useMutation({
    mutationFn: async ({ id, item }: { id: number; item: string }): Promise<ContentTask> => {
      const { data, error } = await api.POST('/api/v1/curriculum/content-tasks/{id}/submit/', { params: { path: { id } }, body: { item_id: item } });
      if (error || !data) fail(error, 'Could not send the item for the task.');
      return data;
    },
    onSuccess: settle,
  });
}

/** A class's books, subject by subject (platform admins, docs/curriculum-ncdc.md N6a). */
export function useBookPlans(classId: number | null, enabled = true) {
  return useQuery({
    queryKey: [...CONTENT_KEY, 'books', classId],
    enabled: enabled && classId !== null,
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<BookPlanSummary> => {
      const { data, error } = await api.GET('/api/v1/curriculum/book-plans/classes/{class}/', { params: { path: { class: classId ?? 0 } } });
      if (error || !data) fail(error, 'Could not load the book plans.');
      return data;
    },
  });
}

/** A subject's two books and their chapters (platform admins). */
export function useBookPlan(classId: number, subjectId: number) {
  return useQuery({
    queryKey: [...CONTENT_KEY, 'books', classId, subjectId],
    queryFn: async (): Promise<BookPlan> => {
      const { data, error } = await api.GET('/api/v1/curriculum/book-plans/classes/{class}/subjects/{subject}/', {
        params: { path: { class: classId, subject: subjectId } },
      });
      if (error || !data) fail(error, 'Could not load the book plan.');
      return data;
    },
  });
}

/** Setting a book's length, or 0 to go back to the specification's or Maple's default (platform admins). */
export function useSetBookPages(classId: number, subjectId: number) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ book, pages }: { book: BookKind; pages: number }): Promise<BookPlan> => {
      const { data, error } = await api.PUT('/api/v1/curriculum/book-plans/classes/{class}/subjects/{subject}/pages/', {
        params: { path: { class: classId, subject: subjectId } },
        body: { book, pages },
      });
      if (error || !data) fail(error, 'Could not set the book’s length.');
      return data;
    },
    onSuccess: () => client.invalidateQueries({ queryKey: [...CONTENT_KEY, 'books', classId] }),
  });
}
