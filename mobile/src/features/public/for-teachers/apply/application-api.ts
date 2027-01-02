/**
 * The signed-in teacher's application (GET/PUT /api/v1/teacher-application/), its documents and photo,
 * submitting it, and the subjects to choose from (GET /api/v1/curriculum/subjects/). Every write goes
 * through useSubmit, so a double press saves once.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { api, API_URL, session } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import { useSubmit } from '@/lib/api/use-submit';
import { addFile } from '@/lib/form-file';

import { type Answers, type Application, applicationFromApi, type DocumentKind, tutorSubjects } from './application';

type ApiApplication = components['schemas']['TeacherApplication'];

export const APPLICATION_KEY = ['teacher-application'] as const;
const SUBJECTS_KEY = ['curriculum', 'subject-names'] as const;
const STALE_MS = 60_000;

/** A file the teacher chose: its bytes and its name. */
export interface ChosenFile {
  blob: Blob;
  name: string;
}

export type ApplicationState =
  | { status: 'loading' }
  | { status: 'not_teacher' }
  | { status: 'failed'; retry: () => void }
  | { status: 'ready'; application: Application; /** The API's answer, for pages that draw it their own way. */ raw?: ApiApplication };

const detailOf = (error: unknown, fallback: string) => (error as { detail?: string } | undefined)?.detail ?? fallback;

class NotTeacher extends Error {}

export function useTeacherApplication(enabled: boolean): ApplicationState {
  const query = useQuery({
    enabled,
    queryKey: APPLICATION_KEY,
    queryFn: async () => {
      const { data, error, response } = await api.GET('/api/v1/teacher-application/');
      if (response.status === 403) throw new NotTeacher();
      if (error || !data) throw new Error('Could not load your application.');
      return data;
    },
    retry: (count, error) => !(error instanceof NotTeacher) && count < 2,
    staleTime: STALE_MS,
  });
  if (query.error instanceof NotTeacher) return { status: 'not_teacher' };
  if (query.isError) return { status: 'failed', retry: () => void query.refetch() };
  if (!query.data) return { status: 'loading' };
  return { status: 'ready', application: applicationFromApi(query.data, API_URL), raw: query.data };
}

function useKeep() {
  const client = useQueryClient();
  return (data: ApiApplication) => client.setQueryData(APPLICATION_KEY, data);
}

/** Keeps the answers as a draft. */
export function useSaveAnswers() {
  const keep = useKeep();
  return useSubmit(async (answers: Answers) => {
    const { data, error } = await api.PUT('/api/v1/teacher-application/', { body: { answers } });
    if (error || !data) throw new Error(detailOf(error, 'Could not save your application. Please try again.'));
    return data;
  }, keep);
}

/** Submits the application for Maple to review. */
export function useSubmitApplication() {
  const keep = useKeep();
  return useSubmit(async (body: { confirm_accurate: boolean; accept_terms: boolean }) => {
    const { data, error } = await api.POST('/api/v1/teacher-application/submit/', { body });
    if (error || !data) throw new Error(detailOf(error, 'Could not submit your application. Please try again.'));
    return data;
  }, keep);
}

function formOf(file: ChosenFile): FormData {
  const form = new FormData();
  addFile(form, 'file', file.blob, file.name);
  return form;
}

/** Adds a document, then reloads the application so every step sees it. */
export function useUploadDocument() {
  const client = useQueryClient();
  return useSubmit(
    async ({ kind, file }: { kind: DocumentKind; file: ChosenFile }) => {
      const { data, error } = await api.POST('/api/v1/teacher-application/documents/', {
        params: { query: { kind } },
        body: formOf(file) as never,
        bodySerializer: (body: unknown) => body as FormData,
      });
      if (error || !data) throw new Error(detailOf(error, 'Could not upload that document. Please try again.'));
      return data;
    },
    () => client.invalidateQueries({ queryKey: APPLICATION_KEY }),
  );
}

export function useRemoveDocument() {
  const client = useQueryClient();
  return useSubmit(
    async (id: string) => {
      const { error, response } = await api.DELETE('/api/v1/teacher-application/documents/{id}/', { params: { path: { id } } });
      if (error || response.status !== 204) throw new Error(detailOf(error, 'Could not remove that document. Please try again.'));
      return id;
    },
    () => client.invalidateQueries({ queryKey: APPLICATION_KEY }),
  );
}

/** Uploads the teacher's photo and makes it their profile photo, which the application shows. */
export function useUploadPhoto() {
  const client = useQueryClient();
  return useSubmit(
    async (file: ChosenFile) => {
      const uploaded = await session.fetch(new Request(`${API_URL}/api/v1/media/`, { method: 'POST', body: formOf(file) }));
      const media = (await uploaded.json().catch(() => ({}))) as { id?: string; detail?: string };
      if (!uploaded.ok || !media.id) throw new Error(media.detail ?? 'Could not upload your photo. Please try again.');
      const { error } = await api.PUT('/api/v1/media/profile-photo/', { body: { media: media.id } });
      if (error) throw new Error(detailOf(error, 'Could not use that photo. Please try again.'));
      return media.id;
    },
    () => client.invalidateQueries({ queryKey: APPLICATION_KEY }),
  );
}

/** The subjects a tutor chooses from, each once, in order; empty until they load. */
export function useSubjectNames(enabled: boolean): string[] {
  const query = useQuery({
    enabled,
    queryKey: SUBJECTS_KEY,
    queryFn: async () => {
      const res = await session.fetch(new Request(`${API_URL}/api/v1/curriculum/subjects/`));
      const body = (await res.json().catch(() => null)) as { results?: unknown } | null;
      if (!res.ok || !Array.isArray(body?.results)) throw new Error('Could not load the subjects.');
      const names = body.results.flatMap((s) => (typeof (s as { name?: unknown }).name === 'string' ? [(s as { name: string }).name.trim()] : []));
      return tutorSubjects(names.filter(Boolean));
    },
    staleTime: STALE_MS * 10,
  });
  return query.data ?? [];
}
