/**
 * Live Go backend API hooks for the Teacher Storefront Editor (/teach/storefront):
 * - GET /api/v1/teacher/storefront/
 * - PUT /api/v1/teacher/storefront/
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { API_URL, session } from '@/lib/api/client';

import type { SaveStorefrontPayload, TeacherStorefrontApiResponse } from './storefront-data';

export const TEACHER_STOREFRONT_KEY = ['teacher', 'storefront'] as const;

async function parseJson<T>(res: Response, fallback: string): Promise<T> {
  const data = (await res.json().catch(() => null)) as (T & { detail?: string }) | null;
  if (!res.ok || !data) throw new Error(data?.detail ?? fallback);
  return data;
}

export function useTeacherStorefrontApi() {
  return useQuery({
    queryKey: TEACHER_STOREFRONT_KEY,
    queryFn: async (): Promise<TeacherStorefrontApiResponse> => {
      const res = await session.fetch(new Request(`${API_URL}/api/v1/teacher/storefront/`));
      return parseJson<TeacherStorefrontApiResponse>(res, 'Could not load your storefront.');
    },
    staleTime: 30_000,
  });
}

export function useSaveTeacherStorefront() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (body: SaveStorefrontPayload): Promise<TeacherStorefrontApiResponse> => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/teacher/storefront/`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }),
      );
      return parseJson<TeacherStorefrontApiResponse>(res, 'Could not save storefront.');
    },
    onSuccess: (saved) => {
      client.setQueryData(TEACHER_STOREFRONT_KEY, saved);
    },
  });
}
