/**
 * Questions in a book on the Go API: what a reader is asked (GET /api/v1/library/items/{id}/questions/), their answer
 * (PUT /api/v1/library/questions/{question}/answer/), and what a teacher asks one class (GET and PUT …/questions/{class}/).
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { api } from '@/lib/api/client';

import type { BookQuestions, BookQuestionsInput, ReaderQuestion } from './book-questions';

const SEND_FAILED = 'That didn’t go through. Please try again.';
const readerKey = (item: string) => ['book-questions', item] as const;
const classKey = (item: string, klass: number) => ['book-questions', item, klass] as const;
const detail = (error: unknown) => (error as { detail?: string } | undefined)?.detail;

/** What the learner's classes ask them in a book. */
export function useReaderQuestions(item: string) {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: readerKey(item),
    queryFn: async (): Promise<ReaderQuestion[]> => {
      const { data, error } = await api.GET('/api/v1/library/items/{id}/questions/', { params: { path: { id: item } } });
      if (error || !data) throw new Error(detail(error) ?? 'Could not load the questions in this book.');
      return data.questions;
    },
  });
  /** Keeps an answer, or with none leaves the question for now; throws the API's reason when it is refused. */
  const answer = useCallback(
    async (question: number, words: string): Promise<void> => {
      const { data, error } = await api.PUT('/api/v1/library/questions/{question}/answer/', { params: { path: { question } }, body: words ? { answer: words } : { skip: true } });
      if (error || !data) throw new Error(detail(error) ?? SEND_FAILED);
      client.setQueryData<ReaderQuestion[]>(readerKey(item), (all) => all?.map((q) => (q.id === data.id ? data : q)));
    },
    [client, item],
  );
  return { questions: query.data ?? [], answer };
}

/** What one class is asked in a book, for its teacher. */
export function useClassQuestions(item: string, klass: number) {
  return useQuery({
    queryKey: classKey(item, klass),
    // Opened again, it shows the answers that came in since; it never reloads under a teacher who is writing.
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async (): Promise<BookQuestions> => {
      const { data, error } = await api.GET('/api/v1/library/items/{id}/questions/{class}/', { params: { path: { id: item, class: klass } } });
      if (error || !data) throw new Error(detail(error) ?? 'Could not load the questions.');
      return data;
    },
  });
}

/** Saves every question the class should have; answers the API's refusal in its own words, or nothing. */
export function useSaveClassQuestions(item: string, klass: number) {
  const client = useQueryClient();
  return useCallback(
    async (body: BookQuestionsInput): Promise<string | undefined> => {
      try {
        const { data, error } = await api.PUT('/api/v1/library/items/{id}/questions/{class}/', { params: { path: { id: item, class: klass } }, body });
        if (error || !data) return detail(error) ?? SEND_FAILED;
        client.setQueryData(classKey(item, klass), data);
        return undefined;
      } catch {
        return SEND_FAILED;
      }
    },
    [client, item, klass],
  );
}
