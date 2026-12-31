/**
 * A learner's own notes, bookmarks and highlights in a book Maple holds. They live under their own query keys, not
 * under ['library'], so recording a page turn (which refreshes the library) doesn't fetch them again.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';

export type LibraryNote = components['schemas']['LibraryNote'];
export type LibraryBookmark = components['schemas']['LibraryBookmark'];
export type LibraryHighlight = components['schemas']['LibraryHighlight'];
export type HighlightColor = LibraryHighlight['color'];

const notesKey = (item: string) => ['library-notes', item] as const;
const bookmarksKey = (item: string) => ['library-bookmarks', item] as const;
const highlightsKey = (item: string) => ['library-highlights', item] as const;

function fail(error: { detail?: string } | undefined, fallback: string): never {
  throw new Error(error?.detail ?? fallback);
}

/** The note says something else now: it was changed on another device after it was opened here. */
export class NoteChanged extends Error {
  constructor(
    message: string,
    readonly current: string,
  ) {
    super(message);
  }
}

/** The learner's notes in a book, by page then when written. */
export function useBookNotes(item: string) {
  return useQuery({
    queryKey: notesKey(item),
    queryFn: async (): Promise<LibraryNote[]> => {
      const { data, error } = await api.GET('/api/v1/library/items/{id}/notes/', { params: { path: { id: item } } });
      if (error || !data) fail(error, 'Could not load your notes.');
      return data.results;
    },
  });
}

/** Add, change and delete the learner's notes in a book; each refreshes the list. */
export function useNoteActions(item: string) {
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: notesKey(item) });
  const add = useMutation({
    mutationFn: async ({ page, body }: { page: number; body: string }) => {
      const { data, error } = await api.POST('/api/v1/library/items/{id}/notes/', { params: { path: { id: item } }, body: { page, body } });
      if (error || !data) fail(error, 'Could not save your note.');
      return data;
    },
    onSuccess: refresh,
  });
  const edit = useMutation({
    mutationFn: async ({ id, body, was }: { id: string; body: string; was: string }) => {
      const { data, error } = await api.PATCH('/api/v1/library/notes/{note}/', { params: { path: { note: id } }, body: { body, was } });
      if (error && 'current' in error) throw new NoteChanged(error.detail, error.current);
      if (error || !data) fail(error, 'Could not change your note.');
      return data;
    },
    onSettled: refresh,
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await api.DELETE('/api/v1/library/notes/{note}/', { params: { path: { note: id } } });
      if (error) fail(error, 'Could not delete your note.');
    },
    onSuccess: refresh,
  });
  return { add, edit, remove };
}

/** The pages the learner bookmarked in a book, in page order. */
export function useBookmarks(item: string) {
  return useQuery({
    queryKey: bookmarksKey(item),
    queryFn: async (): Promise<LibraryBookmark[]> => {
      const { data, error } = await api.GET('/api/v1/library/items/{id}/bookmarks/', { params: { path: { id: item } } });
      if (error || !data) fail(error, 'Could not load your bookmarks.');
      return data.results;
    },
  });
}

/** Bookmark a page, or take its bookmark away. */
export function useSetBookmark(item: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ page, on }: { page: number; on: boolean }) => {
      const path = { id: item, page };
      const { error } = on
        ? await api.PUT('/api/v1/library/items/{id}/bookmarks/{page}/', { params: { path } })
        : await api.DELETE('/api/v1/library/items/{id}/bookmarks/{page}/', { params: { path } });
      if (error) fail(error, on ? 'Could not bookmark this page.' : 'Could not remove the bookmark.');
    },
    onSuccess: () => client.invalidateQueries({ queryKey: bookmarksKey(item) }),
  });
}

/** The learner's highlights in a book, by page then when made. */
export function useHighlights(item: string) {
  return useQuery({
    queryKey: highlightsKey(item),
    queryFn: async (): Promise<LibraryHighlight[]> => {
      const { data, error } = await api.GET('/api/v1/library/items/{id}/highlights/', { params: { path: { id: item } } });
      if (error || !data) fail(error, 'Could not load your highlights.');
      return data.results;
    },
  });
}

/** A highlight to add: the words, their page, a colour, and their boxes as fractions of the page. */
export interface NewHighlight {
  page: number;
  quote: string;
  color: HighlightColor;
  rects: number[][];
}

/** Add and remove the learner's highlights in a book; each refreshes the list. */
export function useHighlightActions(item: string) {
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: highlightsKey(item) });
  const add = useMutation({
    mutationFn: async (body: NewHighlight) => {
      const { data, error } = await api.POST('/api/v1/library/items/{id}/highlights/', { params: { path: { id: item } }, body });
      if (error || !data) fail(error, 'Could not save your highlight.');
      return data;
    },
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await api.DELETE('/api/v1/library/highlights/{highlight}/', { params: { path: { highlight: id } } });
      if (error) fail(error, 'Could not remove your highlight.');
    },
    onSuccess: refresh,
  });
  return { add, remove };
}
