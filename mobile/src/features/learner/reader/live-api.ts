/**
 * One library item for the book reader: the item (GET /api/v1/library/items/{id}/), the learner's
 * progress on it (GET …/progress/), the items the curriculum review places beside it (GET …/related/) and
 * the library list, whose same-subject items stand in when nothing is placed beside it. Both are optional:
 * without them the side panel simply lists nothing.
 */
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { api, API_URL } from '@/lib/api/client';
import { useLibrary } from '@/lib/library/queries';

import { liveBookFrom, type LiveBook } from './live-book';

const problem = (error: unknown, fallback: string) => (error as { detail?: string } | undefined)?.detail ?? fallback;
const NOT_FOUND = 404;

/** The item doesn't exist, or the learner can't see it. */
export class BookNotFound extends Error {}

export function useLiveBook(id: string): { pending: boolean; error: Error | null; missing: boolean; book: LiveBook | null; retry: () => void } {
  const item = useQuery({
    queryKey: ['library', 'item', id],
    retry: (failures, error) => !(error instanceof BookNotFound) && failures < 2,
    queryFn: async () => {
      const { data, error, response } = await api.GET('/api/v1/library/items/{id}/', { params: { path: { id } } });
      if (response.status === NOT_FOUND) throw new BookNotFound(problem(error, 'Not found.'));
      if (error || !data) throw new Error(problem(error, 'Could not load this book.'));
      return data;
    },
  });
  const progress = useQuery({
    queryKey: ['library', 'progress', id],
    enabled: !(item.error instanceof BookNotFound),
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/library/items/{id}/progress/', { params: { path: { id } } });
      if (error || !data) throw new Error(problem(error, 'Could not load your reading progress.'));
      return data;
    },
  });
  const related = useQuery({
    queryKey: ['library', 'related', id],
    enabled: item.isSuccess,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/library/items/{id}/related/', { params: { path: { id } } });
      if (error || !data) throw new Error(problem(error, 'Could not load related resources.'));
      return data.results;
    },
  });
  const library = useLibrary('');
  const book = useMemo(
    () => (item.data && progress.data ? liveBookFrom({ item: item.data, progress: progress.data, library: library.data ?? [], related: related.data, apiBase: API_URL }) : null),
    [item.data, progress.data, library.data, related.data],
  );
  return {
    pending: item.isPending || progress.isPending,
    missing: item.error instanceof BookNotFound,
    error: item.error ?? progress.error ?? null,
    book,
    retry: () => {
      void item.refetch();
      void progress.refetch();
    },
  };
}
