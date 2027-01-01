import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { api, API_URL, session } from '@/lib/api/client';
import { collectPages } from '@/lib/api/pages';
import { useSubmit } from '@/lib/api/use-submit';
import type { components } from '@/lib/api/schema';
import { addFile } from '@/lib/form-file';

import type { AssignedReading, ContinueItem, LibraryItem, LibraryShelf } from './library';

type ItemInput = components['schemas']['LibraryItemInput'];
type ShareInput = components['schemas']['ShareInput'];
type DecisionInput = components['schemas']['LibraryReviewDecision'];
export type ReviewQueue = components['schemas']['LibraryReviewQueue'];
export type ReviewSchool = components['schemas']['LibraryReviewSchool'];

function fail(error: { detail?: string } | undefined, fallback: string): never {
  throw new Error(error?.detail ?? fallback);
}

/** Every library item the person can see (all pages), optionally matching a search or only their own. */
export function useLibrary(search: string, mine = false) {
  const q = search.trim();
  return useQuery({
    queryKey: ['library', q, mine],
    queryFn: (): Promise<LibraryItem[]> =>
      collectPages(async (page) => {
        const query = { page, ...(q ? { q } : {}), ...(mine ? { mine: '1' } : {}) };
        const { data, error } = await api.GET('/api/v1/library/items/', { params: { query } });
        if (error || !data) fail(error, 'Could not load the library.');
        return data;
      }),
  });
}

/** Maple's learner's books for a class and subject, which a teacher's guide may go with (N6b). */
export function useMapleBooks(classLevel: number | null, subject: number | null) {
  return useQuery({
    queryKey: ['library', 'maple-books', classLevel, subject],
    enabled: classLevel !== null && subject !== null,
    queryFn: async (): Promise<LibraryItem[]> => {
      const query = { content_type: 'textbook', class_level: classLevel ?? undefined, subject: subject ?? undefined };
      const { data, error } = await api.GET('/api/v1/library/items/', { params: { query } });
      if (error || !data) fail(error, 'Could not load Maple’s learner’s books.');
      return data.results.filter((b) => b.visibility_scope === 'global');
    },
  });
}

/** Reading assigned to the student, or to a parent's children. */
export function useAssignedReading() {
  return useQuery({
    queryKey: ['library', 'assigned'],
    queryFn: async (): Promise<AssignedReading[]> => {
      const { data, error } = await api.GET('/api/v1/library/assigned/');
      if (error || !data) fail(error, 'Could not load assigned reading.');
      return data.results;
    },
  });
}

/** The learner's unfinished items. */
export function useContinue(enabled: boolean) {
  return useQuery({
    queryKey: ['library', 'continue'],
    enabled,
    queryFn: async (): Promise<ContinueItem[]> => {
      const { data, error } = await api.GET('/api/v1/library/continue/');
      if (error || !data) fail(error, 'Could not load your unfinished items.');
      return data.results;
    },
  });
}

/** The reader's side of the library: My Books, bookmarks, notes, recent and finished reading, their levels and subjects. */
export function useLibraryShelf() {
  return useQuery({
    queryKey: ['library', 'shelf'],
    queryFn: async (): Promise<LibraryShelf> => {
      const { data, error } = await api.GET('/api/v1/library/shelf/');
      if (error || !data) fail(error, 'Could not load your library.');
      return data;
    },
  });
}

/** Adds a book to My Books or takes it out. */
export function useSaveBook() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, saved }: { id: string; saved: boolean }): Promise<boolean> => {
      const params = { path: { id } };
      const { data, error } = saved
        ? await api.PUT('/api/v1/library/items/{id}/save/', { params })
        : await api.DELETE('/api/v1/library/items/{id}/save/', { params });
      if (error || !data) fail(error, saved ? 'Could not add the book to My Books.' : 'Could not take the book out of My Books.');
      return data.saved;
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ['library'] }),
  });
}

export function useAddItem() {
  const client = useQueryClient();
  return useSubmit(
    async (body: ItemInput, key): Promise<LibraryItem> => {
      const { data, error } = await api.POST('/api/v1/library/items/', { params: { header: { 'Idempotency-Key': key } }, body });
      if (error || !data) fail(error, 'Could not add the item.');
      return data;
    },
    () => client.invalidateQueries({ queryKey: ['library'] }),
  );
}

/** Uploads a portrait (books/notes) or landscape (videos) thumbnail image for a library item. */
export function useUploadThumbnail() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, blob, name }: { id: string; blob: Blob; name: string }): Promise<LibraryItem> => {
      const form = new FormData();
      addFile(form, 'file', blob, name);
      const url = `${API_URL.replace(/\/+$/, '')}/api/v1/library/items/${encodeURIComponent(id)}/thumbnail/`;
      const res = await session.fetch(new Request(url, { method: 'PUT', body: form }));
      if (!res.ok) {
        const body = (await res.json().catch(() => undefined)) as { detail?: string } | undefined;
        fail(body, 'Could not upload the thumbnail.');
      }
      return (await res.json()) as LibraryItem;
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['library'] });
      void client.invalidateQueries({ queryKey: ['learner', 'subjects'] });
    },
  });
}

/** The author revises their item; one returned or approved at a reviewing school is submitted again. */
export function useReviseItem() {
  const client = useQueryClient();
  return useSubmit(
    async ({ id, body }: { id: string; body: ItemInput }): Promise<LibraryItem> => {
      const { data, error } = await api.PATCH('/api/v1/library/items/{id}/', { params: { path: { id } }, body });
      if (error || !data) fail(error, 'Could not save your changes.');
      return data;
    },
    () => client.invalidateQueries({ queryKey: ['library'] }),
  );
}

/** What waits for the viewer's review, and the schools whose library they review (6c). */
export function useReviewQueue(enabled: boolean) {
  return useQuery({
    queryKey: ['library', 'reviews'],
    enabled,
    queryFn: async (): Promise<ReviewQueue> => {
      const { data, error } = await api.GET('/api/v1/library/reviews/');
      if (error || !data) fail(error, 'Could not load the items waiting for review.');
      return data;
    },
  });
}

/** A reviewer approves an item with every check, or asks its author for changes. */
export function useDecide() {
  const client = useQueryClient();
  return useSubmit(
    async ({ id, body }: { id: string; body: DecisionInput }): Promise<LibraryItem> => {
      const { data, error } = await api.POST('/api/v1/library/items/{id}/moderate/', { params: { path: { id } }, body });
      if (error || !data) fail(error, 'Could not save your review.');
      return data;
    },
    () => client.invalidateQueries({ queryKey: ['library'] }),
  );
}

/** A school's headteacher, deputy or director of studies turns its library review on or off. */
export function useSetSchoolReview() {
  const client = useQueryClient();
  return useSubmit(
    async ({ school, required }: { school: number; required: boolean }) => {
      const { data, error } = await api.PUT('/api/v1/library/schools/{school}/review/', { params: { path: { school } }, body: { required } });
      if (error || !data) fail(error, 'Could not change the school’s review.');
      return data;
    },
    () => client.invalidateQueries({ queryKey: ['library', 'reviews'] }),
  );
}

export function useShareWithClass() {
  const client = useQueryClient();
  return useSubmit(
    async ({ id, body }: { id: string; body: ShareInput }, key) => {
      const { data, error } = await api.POST('/api/v1/library/items/{id}/share/', { params: { path: { id }, header: { 'Idempotency-Key': key } }, body });
      if (error || !data) fail(error, 'Could not share with the class.');
      return data;
    },
    () => client.invalidateQueries({ queryKey: ['library'] }),
  );
}

/** Where a learner is in an item; `staying` is the same page still open, which changes nothing they can see. */
type ProgressReport = components['schemas']['ProgressInput'] & { staying?: boolean };

/** Students record opening an item, the page they are on and finishing it; Maple counts the reading from these. */
export function useRecordProgress() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ staying: _, ...body }: ProgressReport) => {
      const { data, error } = await api.POST('/api/v1/library/progress/', { body });
      if (error || !data) fail(error, 'Could not save your progress.');
      return data;
    },
    onSuccess: (saved, sent) => (sent.staying && !saved.is_completed ? undefined : client.invalidateQueries({ queryKey: ['library'] })),
  });
}

export type OfflineStatus = components['schemas']['OfflineStatus'];

/** Whether Maple has secure offline learning on, and whether this learner may save books (paid Premium only). */
export function useOfflineStatus() {
  return useQuery({
    queryKey: ['offline-status'],
    queryFn: async (): Promise<OfflineStatus> => {
      const { data, error } = await api.GET('/api/v1/offline/status/');
      if (error || !data) fail(error, 'Could not check offline access.');
      return data;
    },
    staleTime: 5 * 60 * 1000,
  });
}

export type StudyCollection = components['schemas']['LibraryCollection'];

/** The reader's own study collections, latest changed first. */
export function useCollections(enabled = true) {
  return useQuery({
    queryKey: ['library', 'collections'],
    enabled,
    queryFn: async (): Promise<StudyCollection[]> => {
      const { data, error } = await api.GET('/api/v1/library/collections/');
      if (error || !data) fail(error, 'Could not load your collections.');
      return data.results;
    },
  });
}

/** Makes, renames and deletes the reader's collections and puts books in or takes them out; each refreshes the list. */
export function useCollectionActions() {
  const client = useQueryClient();
  const done = () => client.invalidateQueries({ queryKey: ['library', 'collections'] });
  const make = useMutation({
    mutationFn: async (name: string) => {
      const { data, error } = await api.POST('/api/v1/library/collections/', { body: { name } });
      if (error || !data) fail(error, 'Could not make the collection.');
      return data;
    },
    onSuccess: done,
  });
  const rename = useMutation({
    mutationFn: async ({ id, name }: { id: number; name: string }) => {
      const { data, error } = await api.PATCH('/api/v1/library/collections/{collection}/', { params: { path: { collection: id } }, body: { name } });
      if (error || !data) fail(error, 'Could not rename the collection.');
      return data;
    },
    onSuccess: done,
  });
  const remove = useMutation({
    mutationFn: async (id: number) => {
      const { error } = await api.DELETE('/api/v1/library/collections/{collection}/', { params: { path: { collection: id } } });
      if (error) fail(error, 'Could not delete the collection.');
    },
    onSuccess: done,
  });
  const collect = useMutation({
    mutationFn: async ({ id, item, collected }: { id: number; item: string; collected: boolean }) => {
      const params = { path: { collection: id, id: item } };
      const { data, error } = collected
        ? await api.PUT('/api/v1/library/collections/{collection}/items/{id}/', { params })
        : await api.DELETE('/api/v1/library/collections/{collection}/items/{id}/', { params });
      if (error || !data) fail(error, collected ? 'Could not add the book to the collection.' : 'Could not take the book out of the collection.');
      return data.collected;
    },
    onSuccess: done,
  });
  // mutateAsync keeps its identity, so the actions do too and the page needn't redraw for them.
  const { mutateAsync: makeOne } = make;
  const { mutateAsync: renameOne } = rename;
  const { mutateAsync: removeOne } = remove;
  const { mutateAsync: collectOne } = collect;
  return useMemo(
    () => ({
      make: (name: string) => makeOne(name),
      rename: (id: number, name: string) => renameOne({ id, name }),
      remove: (id: number) => removeOne(id),
      setCollected: (id: number, item: string, collected: boolean) => collectOne({ id, item, collected }),
    }),
    [makeOne, renameOne, removeOne, collectOne],
  );
}
