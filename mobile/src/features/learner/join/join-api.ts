import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';

export type JoinableClass = components['schemas']['JoinableClass'];

export const CODE_LENGTH = 6;
const HALF = CODE_LENGTH / 2;

/** The digits of a class code however it was typed or pasted: "482 915", "482-915" or a whole join link. */
export const codeDigits = (typed: string): string => typed.replace(/\D/g, '').slice(0, CODE_LENGTH);

/** As the teacher's page shows it: "482 915". */
export const printedCode = (digits: string): string => (digits.length > HALF ? `${digits.slice(0, HALF)} ${digits.slice(HALF)}` : digits);

const key = (code: string) => ['join-class', code] as const;
const problem = (error: unknown, fallback: string) => (error as { detail?: string } | undefined)?.detail ?? fallback;

export function useJoinableClass(code: string, enabled: boolean) {
  return useQuery({
    queryKey: key(code),
    enabled: enabled && code.length === CODE_LENGTH,
    retry: false,
    queryFn: async (): Promise<JoinableClass> => {
      const { data, error } = await api.GET('/api/v1/learner/class-spaces/{code}/', { params: { path: { code } } });
      if (error || !data) throw new Error(problem(error, 'Could not look up that class. Try again.'));
      return data;
    },
  });
}

export function useJoinClass(code: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (): Promise<JoinableClass> => {
      const { data, error } = await api.POST('/api/v1/learner/class-spaces/{code}/', { params: { path: { code } } });
      if (error || !data) throw new Error(problem(error, 'Could not join that class. Try again.'));
      return data;
    },
    // Everything the learner sees may now include this class's work.
    onSuccess: () => client.invalidateQueries(),
  });
}
