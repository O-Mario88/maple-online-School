/**
 * API calls for Teach › Library (/teach/library), the teacher's Resource Library on the Go API:
 * - GET /api/v1/teacher/library/ at a folder, collection, section or the trash
 * - POST folders/, collections/ and files/ (multipart upload); GET colleagues/
 * - files/{id}/: DELETE (trash), restore/, open/, download/, favorite/ (PUT, DELETE), shares/ (PUT), versions/ (POST), versions/{n}/open/, front/ (PUT)
 */
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { paperFields, type PaperUpload } from '@/features/teacher/papers/paper-upload';
import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import { addFile } from '@/lib/form-file';

import type { LibraryPlace } from './library-data';

export type LibraryPage = components['schemas']['TeacherLibraryPage'];
export type LibraryPerson = components['schemas']['TeacherLibraryPerson'];
export type NewLibraryFolder = components['schemas']['NewTeacherLibraryFolder'];
export type NewLibraryCollection = components['schemas']['NewTeacherLibraryCollection'];

export const TEACHER_LIBRARY_KEY = ['teacher', 'library'] as const;
const STALE_MS = 30_000;

const problem = (error: unknown, fallback: string): string =>
  (error as { detail?: string } | undefined)?.detail ?? fallback;

export function useTeacherLibrary(place: LibraryPlace) {
  return useQuery({
    queryKey: [...TEACHER_LIBRARY_KEY, place],
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/teacher/library/', {
        params: {
          query: {
            section: place.section,
            folder: place.folder,
            collection: place.collection,
            trash: place.trash ? '1' : undefined,
            file: place.file,
          },
        },
      });
      if (error || !data) throw new Error(problem(error, 'Could not load your library.'));
      return data;
    },
    placeholderData: keepPreviousData,
    staleTime: STALE_MS,
  });
}

export interface LibraryUpload {
  title: string;
  contentType: string;
  file: { blob: Blob; name: string };
  thumbnail?: { blob: Blob; name: string } | null;
  folder?: number;
  collection?: number;
  /** Which past paper it is and whom it is for, for one that goes to learners. */
  paper?: PaperUpload;
}

/** The library's calls; each refreshes the page once it is done and throws the API's reason when it fails. */
export function useLibraryActions() {
  const client = useQueryClient();
  const refresh = useCallback(() => client.invalidateQueries({ queryKey: TEACHER_LIBRARY_KEY }), [client]);

  const createFolder = useCallback(
    async (body: NewLibraryFolder) => {
      const { data, error } = await api.POST('/api/v1/teacher/library/folders/', { body });
      if (error || !data) throw new Error(problem(error, 'Could not make that folder.'));
      await refresh();
      return data;
    },
    [refresh],
  );

  const createCollection = useCallback(
    async (body: NewLibraryCollection) => {
      const { data, error } = await api.POST('/api/v1/teacher/library/collections/', { body });
      if (error || !data) throw new Error(problem(error, 'Could not start that collection.'));
      await refresh();
      return data;
    },
    [refresh],
  );

  const upload = useCallback(
    async (u: LibraryUpload) => {
      const form = new FormData();
      form.append('title', u.title);
      form.append('content_type', u.contentType);
      if (u.folder !== undefined) form.append('folder_id', String(u.folder));
      if (u.collection !== undefined) form.append('collection_id', String(u.collection));
      if (u.paper) Object.entries(paperFields(u.paper)).forEach(([name, value]) => form.append(name, value));
      addFile(form, 'file', u.file.blob, u.file.name);
      if (u.thumbnail) addFile(form, 'thumbnail', u.thumbnail.blob, u.thumbnail.name);
      const { data, error } = await api.POST('/api/v1/teacher/library/files/', {
        body: form as never,
        bodySerializer: (body: unknown) => body as FormData,
      });
      if (error || !data) throw new Error(problem(error, 'Could not upload that file.'));
      await refresh();
      return data;
    },
    [refresh],
  );

  const link = useCallback(
    async (id: string, kind: 'open' | 'download') => {
      const params = { params: { path: { id } } };
      const { data, error } =
        kind === 'open'
          ? await api.POST('/api/v1/teacher/library/files/{id}/open/', params)
          : await api.POST('/api/v1/teacher/library/files/{id}/download/', params);
      if (error || !data) throw new Error(problem(error, 'Could not open that file.'));
      void refresh();
      return data.url;
    },
    [refresh],
  );

  const setFavorite = useCallback(
    async (id: string, on: boolean) => {
      const params = { params: { path: { id } } };
      const { error } = on
        ? await api.PUT('/api/v1/teacher/library/files/{id}/favorite/', params)
        : await api.DELETE('/api/v1/teacher/library/files/{id}/favorite/', params);
      if (error) throw new Error(problem(error, 'Could not change your favourites.'));
      await refresh();
    },
    [refresh],
  );

  const trash = useCallback(
    async (id: string) => {
      const { error } = await api.DELETE('/api/v1/teacher/library/files/{id}/', { params: { path: { id } } });
      if (error) throw new Error(problem(error, 'Could not move that file to the trash.'));
      await refresh();
    },
    [refresh],
  );

  const restore = useCallback(
    async (id: string) => {
      const { error } = await api.POST('/api/v1/teacher/library/files/{id}/restore/', { params: { path: { id } } });
      if (error) throw new Error(problem(error, 'Could not restore that file.'));
      await refresh();
    },
    [refresh],
  );

  const share = useCallback(
    async (id: string, userIds: number[]) => {
      const { error } = await api.PUT('/api/v1/teacher/library/files/{id}/shares/', {
        params: { path: { id } },
        body: { user_ids: userIds },
      });
      if (error) throw new Error(problem(error, 'Could not share that file.'));
      await refresh();
    },
    [refresh],
  );

  const addVersion = useCallback(
    async (id: string, v: { file: { blob: Blob; name: string }; whatChanged: string; openInWork: boolean }) => {
      const form = new FormData();
      form.append('what_changed', v.whatChanged);
      form.append('open_in_work', String(v.openInWork));
      addFile(form, 'file', v.file.blob, v.file.name);
      const { error } = await api.POST('/api/v1/teacher/library/files/{id}/versions/', {
        params: { path: { id } },
        body: form as never,
        bodySerializer: (body: unknown) => body as FormData,
      });
      if (error) throw new Error(problem(error, 'Could not add that version.'));
      await refresh();
    },
    [refresh],
  );

  const saveFront = useCallback(
    async (id: string, version: number, front: { blob: Blob; name: string }) => {
      const form = new FormData();
      form.append('version', String(version));
      addFile(form, 'front', front.blob, front.name);
      const { error } = await api.PUT('/api/v1/teacher/library/files/{id}/front/', {
        params: { path: { id } },
        body: form as never,
        bodySerializer: (body: unknown) => body as FormData,
      });
      if (error) throw new Error(problem(error, 'Could not keep that cover.'));
      await refresh();
    },
    [refresh],
  );

  const versionLink = useCallback(async (id: string, version: number) => {
    const { data, error } = await api.POST('/api/v1/teacher/library/files/{id}/versions/{version}/open/', { params: { path: { id, version } } });
    if (error || !data) throw new Error(problem(error, 'Could not open that version.'));
    return data.url;
  }, []);

  return { createFolder, createCollection, upload, link, setFavorite, trash, restore, share, addVersion, versionLink, saveFront };
}

export function useLibraryColleagues(enabled: boolean) {
  return useQuery({
    enabled,
    queryKey: [...TEACHER_LIBRARY_KEY, 'colleagues'],
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/teacher/library/colleagues/');
      if (error || !data) throw new Error(problem(error, 'Could not load your colleagues.'));
      return data.results;
    },
    staleTime: STALE_MS,
  });
}
