/**
 * API calls for Teach › Course editor (/teach/course-editor), the teacher's courses on the Go API:
 * - GET/POST /api/v1/teacher/courses/; GET/PATCH {id}/, POST {id}/duplicate/ and {id}/publish/
 * - POST {id}/modules/, modules/{id}/lessons/ and {id}/order/; PUT {id}/objectives/
 * - GET/PATCH/DELETE lessons/{id}/, PUT lessons/{id}/blocks/ and lessons/{id}/questions/
 * - GET/POST {id}/files/ (multipart upload)
 * - GET/POST studio/: the curriculum subjects Teach › Studio builds from, and building a draft from one
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import { addFile } from '@/lib/form-file';

import type { ApiBlockInput, ApiChange, ApiLessonPatch } from './course-data';

type ApiQuestion = components['schemas']['TeacherCourseQuestion'];

export const TEACHER_COURSES_KEY = ['teacher', 'courses'] as const;
const STALE_MS = 15_000;

const problem = (error: unknown, fallback: string): string => (error as { detail?: string } | undefined)?.detail ?? fallback;

/** Throws the API's reason when a call failed, so the editor can say it. */
function must<T>(r: { data?: T; error?: unknown }, fallback: string): T {
  if (r.error !== undefined || r.data === undefined) throw new Error(problem(r.error, fallback));
  return r.data;
}

export function useMyCourses() {
  return useQuery({
    queryKey: [...TEACHER_COURSES_KEY, 'list'],
    queryFn: async () => must(await api.GET('/api/v1/teacher/courses/'), 'Could not load your subjects.').courses,
    staleTime: STALE_MS,
  });
}

export function useCourse(id: number | null) {
  return useQuery({
    queryKey: [...TEACHER_COURSES_KEY, 'course', id],
    queryFn: async () => must(await api.GET('/api/v1/teacher/courses/{id}/', { params: { path: { id: id ?? 0 } } }), 'Could not load this subject.'),
    enabled: id !== null,
    staleTime: STALE_MS,
  });
}

export function useCourseFiles(id: number | null) {
  return useQuery({
    queryKey: [...TEACHER_COURSES_KEY, 'files', id],
    queryFn: async () => must(await api.GET('/api/v1/teacher/courses/{id}/files/', { params: { path: { id: id ?? 0 } } }), 'Could not load the files.').files,
    enabled: id !== null,
    staleTime: STALE_MS,
  });
}

export function useStudioChoices() {
  return useQuery({
    queryKey: [...TEACHER_COURSES_KEY, 'studio'],
    queryFn: async () => must(await api.GET('/api/v1/teacher/courses/studio/'), 'Could not load the curriculum subjects.').choices,
    staleTime: STALE_MS,
  });
}

export function useLesson(id: number | null) {
  return useQuery({
    queryKey: [...TEACHER_COURSES_KEY, 'lesson', id],
    queryFn: async () => must(await api.GET('/api/v1/teacher/courses/lessons/{id}/', { params: { path: { id: id ?? 0 } } }), 'Could not load this lesson.'),
    enabled: id !== null,
    staleTime: STALE_MS,
  });
}

export interface CourseUpload {
  file: { blob: Blob; name: string };
  title?: string;
  moduleId?: number;
  lessonId?: number;
  listed?: boolean;
}

/** The editor's calls; each refreshes what it changed and throws the API's reason when it fails. */
export function useCourseActions() {
  const client = useQueryClient();
  const refresh = useCallback((...what: readonly unknown[]) => client.invalidateQueries({ queryKey: [...TEACHER_COURSES_KEY, ...what] }), [client]);

  const create = useCallback(
    async (title: string) => {
      const out = must(await api.POST('/api/v1/teacher/courses/', { body: { title } }), 'Could not start a subject.');
      await refresh('list');
      return out;
    },
    [refresh],
  );
  const change = useCallback(
    async (id: number, body: ApiChange) => {
      const out = must(await api.PATCH('/api/v1/teacher/courses/{id}/', { params: { path: { id } }, body }), 'Could not save the subject.');
      client.setQueryData([...TEACHER_COURSES_KEY, 'course', id], out);
      return out;
    },
    [client],
  );
  const build = useCallback(
    async (subjectId: number, classLevelId: number) => {
      const out = must(
        await api.POST('/api/v1/teacher/courses/studio/', { body: { subject_id: subjectId, class_level_id: classLevelId } }),
        'Could not build the draft.',
      );
      client.setQueryData([...TEACHER_COURSES_KEY, 'course', out.id], out);
      await refresh('list');
      return out;
    },
    [client, refresh],
  );
  const duplicate = useCallback(
    async (id: number) => {
      const out = must(await api.POST('/api/v1/teacher/courses/{id}/duplicate/', { params: { path: { id } } }), 'Could not copy the subject.');
      await refresh('list');
      return out;
    },
    [refresh],
  );
  const publish = useCallback(
    async (id: number) => {
      const out = must(await api.POST('/api/v1/teacher/courses/{id}/publish/', { params: { path: { id } } }), 'Could not publish the subject.');
      client.setQueryData([...TEACHER_COURSES_KEY, 'course', id], out);
      await refresh('list');
      return out;
    },
    [client, refresh],
  );
  const addModule = useCallback(
    async (course: number, title: string) => {
      const out = must(await api.POST('/api/v1/teacher/courses/{id}/modules/', { params: { path: { id: course } }, body: { title } }), 'Could not add the module.');
      await refresh('course', course);
      return out;
    },
    [refresh],
  );
  const addLesson = useCallback(
    async (course: number, module: number, title: string, kind: 'lesson' | 'quiz' = 'lesson') => {
      const out = must(
        await api.POST('/api/v1/teacher/courses/modules/{id}/lessons/', { params: { path: { id: module } }, body: { title, kind } }),
        'Could not add the lesson.',
      );
      await refresh('course', course);
      return out;
    },
    [refresh],
  );
  const order = useCallback(
    async (course: number, modules: { id: number; lessons: number[] }[]) => {
      const out = must(await api.POST('/api/v1/teacher/courses/{id}/order/', { params: { path: { id: course } }, body: { modules } }), 'Could not move the lesson.');
      client.setQueryData([...TEACHER_COURSES_KEY, 'course', course], out);
      return out;
    },
    [client],
  );
  const objectives = useCallback(
    async (course: number, list: readonly string[]) => {
      must(await api.PUT('/api/v1/teacher/courses/{id}/objectives/', { params: { path: { id: course } }, body: { objectives: [...list] } }), 'Could not save the objectives.');
      await refresh('course', course);
    },
    [refresh],
  );
  const changeLesson = useCallback(
    async (course: number, lesson: number, body: ApiLessonPatch) => {
      const out = must(await api.PATCH('/api/v1/teacher/courses/lessons/{id}/', { params: { path: { id: lesson } }, body }), 'Could not save the lesson.');
      client.setQueryData([...TEACHER_COURSES_KEY, 'lesson', lesson], out);
      if (body.title !== undefined || body.notes !== undefined) await refresh('course', course);
      return out;
    },
    [client, refresh],
  );
  const removeLesson = useCallback(
    async (course: number, lesson: number) => {
      const r = await api.DELETE('/api/v1/teacher/courses/lessons/{id}/', { params: { path: { id: lesson } } });
      if (r.error !== undefined) throw new Error(problem(r.error, 'Could not delete the lesson.'));
      await refresh('course', course);
    },
    [refresh],
  );
  const blocks = useCallback(
    async (course: number, lesson: number, list: ApiBlockInput[]) => {
      const out = must(await api.PUT('/api/v1/teacher/courses/lessons/{id}/blocks/', { params: { path: { id: lesson } }, body: { blocks: list } }), 'Could not save the lesson’s content.');
      client.setQueryData([...TEACHER_COURSES_KEY, 'lesson', lesson], out);
      await refresh('course', course);
      return out;
    },
    [client, refresh],
  );
  const questions = useCallback(
    async (course: number, lesson: number, list: Pick<ApiQuestion, 'question' | 'answer' | 'options'>[]) => {
      const out = must(await api.PUT('/api/v1/teacher/courses/lessons/{id}/questions/', { params: { path: { id: lesson } }, body: { questions: list } }), 'Could not save the questions.');
      client.setQueryData([...TEACHER_COURSES_KEY, 'lesson', lesson], out);
      await refresh('course', course);
      return out;
    },
    [client, refresh],
  );
  const upload = useCallback(
    async (course: number, u: CourseUpload) => {
      const form = new FormData();
      addFile(form, 'file', u.file.blob, u.file.name);
      if (u.title) form.append('title', u.title);
      if (u.moduleId !== undefined) form.append('module_id', String(u.moduleId));
      if (u.lessonId !== undefined) form.append('lesson_id', String(u.lessonId));
      if (u.listed === false) form.append('listed', 'false');
      const out = must(
        await api.POST('/api/v1/teacher/courses/{id}/files/', {
          params: { path: { id: course } },
          body: form as never,
          bodySerializer: (body: unknown) => body as FormData,
        }),
        'Could not upload that file.',
      );
      await refresh('files', course);
      return out;
    },
    [refresh],
  );

  return { create, build, change, duplicate, publish, addModule, addLesson, order, objectives, changeLesson, removeLesson, blocks, questions, upload };
}
