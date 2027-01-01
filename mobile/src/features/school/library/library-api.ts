/**
 * School admin › Library's calls to the Go API: the school's library (counts, folders, the resources matching the
 * filters, storage, who it may share with), Maple's public library, other schools' resources and the access requests,
 * and the page's actions (upload, new folder, rename and move, trash, download, share, recommend to a class, request
 * access, reply). Each answers in the API's own words and reloads the library when it went through.
 */
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { api, API_URL, session } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import { addFile } from '@/lib/form-file';
import type { PickedFile } from '@/lib/pick-file';

import type { ApiKind, LibraryQuery } from './library-data';

type Resource = components['schemas']['SchoolLibraryResource'];
type PublicResource = components['schemas']['SchoolLibraryPublicResource'];
type Folder = components['schemas']['SchoolLibraryFolder'];
type AccessRequest = components['schemas']['SchoolLibraryRequest'];
export type Audience = 'all_teachers' | 'department' | 'teachers' | 'classes' | 'parents';

export const SEND_FAILED = 'That didn’t go through. Please try again.';
const key = (school: number) => ['school', school, 'library'] as const;
const detailOf = (error: unknown): string => (error as { detail?: string } | undefined)?.detail ?? SEND_FAILED;

export function useSchoolLibrary(school: number, query: LibraryQuery, limit: number) {
  return useQuery({
    queryKey: [...key(school), 'page', query, limit],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/schools/{school}/library/', { params: { path: { school }, query: { ...query, limit } as never } });
      if (error || !data) throw new Error('Could not load your school’s library.');
      return data;
    },
  });
}

export function useSchoolPublicLibrary(school: number, enabled: boolean) {
  return useQuery({
    queryKey: [...key(school), 'public'],
    enabled,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/schools/{school}/library/public/', { params: { path: { school }, query: { limit: 24 } } });
      if (error || !data) throw new Error('Could not load Maple’s public library.');
      return data;
    },
  });
}

export function useSchoolNetwork(school: number, enabled: boolean) {
  return useQuery({
    queryKey: [...key(school), 'network'],
    enabled,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/schools/{school}/library/network/', { params: { path: { school }, query: { limit: 24 } } });
      if (error || !data) throw new Error('Could not load other schools’ resources.');
      return data;
    },
  });
}

export function useSchoolRequests(school: number, enabled: boolean) {
  return useQuery({
    queryKey: [...key(school), 'requests'],
    enabled,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/schools/{school}/library/requests/', { params: { path: { school } } });
      if (error || !data) throw new Error('Could not load your access requests.');
      return data;
    },
  });
}

export interface Answer<T> {
  data?: T;
  error?: string;
}

export interface UploadFields {
  title: string;
  kind: ApiKind;
  level?: string;
  folder?: number;
}

export interface LibraryActions {
  upload: (file: PickedFile, fields: UploadFields) => Promise<Answer<Resource>>;
  newFolder: (name: string) => Promise<Answer<Folder>>;
  edit: (id: string, change: { title?: string; folder_id?: number; kind?: ApiKind; level?: string }) => Promise<Answer<Resource>>;
  trash: (id: string) => Promise<Answer<unknown>>;
  download: (id: string) => Promise<Answer<{ url: string }>>;
  share: (id: string, audience: Audience, change: { on?: boolean; targets?: number[] }) => Promise<Answer<Resource>>;
  recommend: (id: string, classes: number[]) => Promise<Answer<PublicResource>>;
  requestAccess: (id: string) => Promise<Answer<AccessRequest>>;
  reply: (request: number, text: string) => Promise<Answer<AccessRequest>>;
}

export function useLibraryActions(school: number): LibraryActions {
  const client = useQueryClient();
  return useMemo<LibraryActions>(() => {
    const done = async <T>(answer: Promise<{ data?: T; error?: unknown; response: Response }>, reload = true): Promise<Answer<T>> => {
      try {
        const { data, error, response } = await answer;
        if (error || !response.ok) return { error: detailOf(error) };
        if (reload) await client.invalidateQueries({ queryKey: key(school) });
        return { data: data as T };
      } catch {
        return { error: SEND_FAILED };
      }
    };
    const path = { school };
    return {
      upload: async (file, f) => {
        try {
          const form = new FormData();
          form.append('title', f.title);
          form.append('kind', f.kind);
          if (f.level) form.append('level', f.level);
          if (f.folder) form.append('folder_id', String(f.folder));
          addFile(form, 'file', file.blob, file.name);
          const url = `${API_URL.replace(/\/+$/, '')}/api/v1/schools/${school}/library/items/`;
          const response = await session.fetch(new Request(url, { method: 'POST', body: form }));
          const body = (await response.json().catch(() => ({}))) as Resource & { detail?: string };
          if (!response.ok) return { error: body.detail ?? SEND_FAILED };
          await client.invalidateQueries({ queryKey: key(school) });
          return { data: body };
        } catch {
          return { error: SEND_FAILED };
        }
      },
      newFolder: (name) => done(api.POST('/api/v1/schools/{school}/library/folders/', { params: { path }, body: { name } })),
      edit: (id, change) => done(api.PATCH('/api/v1/schools/{school}/library/items/{id}/', { params: { path: { ...path, id } }, body: change as never })),
      trash: (id) => done(api.DELETE('/api/v1/schools/{school}/library/items/{id}/', { params: { path: { ...path, id } } })),
      download: (id) => done(api.POST('/api/v1/schools/{school}/library/items/{id}/download/', { params: { path: { ...path, id } } })),
      share: (id, audience, change) => done(api.PUT('/api/v1/schools/{school}/library/items/{id}/shares/', { params: { path: { ...path, id } }, body: { audience, ...change } })),
      recommend: (id, classes) => done(api.PUT('/api/v1/schools/{school}/library/public/{id}/recommendations/', { params: { path: { ...path, id } }, body: { classes } })),
      requestAccess: (id) => done(api.POST('/api/v1/schools/{school}/library/network/{id}/access/', { params: { path: { ...path, id } }, body: {} })),
      reply: (request, text) => done(api.POST('/api/v1/schools/{school}/library/requests/{request}/messages/', { params: { path: { ...path, request } }, body: { text } })),
    };
  }, [client, school]);
}
