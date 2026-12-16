/**
 * React Query hooks for Maple Command › Finance › Revenue Recognition (/api/v1/command/revenue-recognition/).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { API_URL, session } from '@/lib/api/client';

import type { RecognitionRules } from '../finance/RecognitionViews';
import type { ApiRecognitionPage } from './recognition-data';

export const COMMAND_RECOGNITION_KEY = ['command', 'revenue-recognition'] as const;

async function parseJson<T>(res: Response, fallback: string): Promise<T> {
  const body = (await res.json().catch(() => null)) as (T & { detail?: string }) | null;
  if (!res.ok || !body) throw new Error(body?.detail ?? fallback);
  return body;
}

export function useMapleRecognition() {
  return useQuery({
    queryKey: COMMAND_RECOGNITION_KEY,
    queryFn: async (): Promise<ApiRecognitionPage> => {
      const res = await session.fetch(new Request(`${API_URL}/api/v1/command/revenue-recognition/`));
      return parseJson<ApiRecognitionPage>(res, 'Could not load revenue recognition.');
    },
    staleTime: 30_000,
  });
}

export function useRecognitionActions() {
  const client = useQueryClient();

  const cancelMut = useMutation({
    mutationFn: async (v: { id: string; reason: string }) => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/command/revenue-recognition/${encodeURIComponent(v.id)}/cancel/`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ reason: v.reason }),
        }),
      );
      return parseJson<{ earned: number; reversed: number; page: ApiRecognitionPage }>(res, 'Could not cancel schedule.');
    },
    onSuccess: (data) => client.setQueryData(COMMAND_RECOGNITION_KEY, data.page),
  });

  const deliverMut = useMutation({
    mutationFn: async (id: string) => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/command/revenue-recognition/${encodeURIComponent(id)}/deliver/`, {
          method: 'POST',
        }),
      );
      return parseJson<{ page: ApiRecognitionPage }>(res, 'Could not mark item delivered.');
    },
    onSuccess: (data) => client.setQueryData(COMMAND_RECOGNITION_KEY, data.page),
  });

  const rulesMut = useMutation({
    mutationFn: async (rules: RecognitionRules) => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/command/revenue-recognition/rules/`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(rules),
        }),
      );
      return parseJson<{ changed: number; page: ApiRecognitionPage }>(res, 'Could not update recognition rules.');
    },
    onSuccess: (data) => client.setQueryData(COMMAND_RECOGNITION_KEY, data.page),
  });

  return useMemo(
    () => ({
      cancel: async (id: string, reason: string): Promise<{ error?: string; earned?: number; reversed?: number }> => {
        try {
          const out = await cancelMut.mutateAsync({ id, reason });
          return { earned: out.earned, reversed: out.reversed };
        } catch (e) {
          return { error: e instanceof Error ? e.message : 'Could not cancel schedule.' };
        }
      },
      deliver: async (id: string): Promise<{ error?: string }> => {
        try {
          await deliverMut.mutateAsync(id);
          return {};
        } catch (e) {
          return { error: e instanceof Error ? e.message : 'Could not mark item delivered.' };
        }
      },
      saveRules: async (rules: RecognitionRules): Promise<{ error?: string; changed?: number }> => {
        try {
          const out = await rulesMut.mutateAsync(rules);
          return { changed: out.changed };
        } catch (e) {
          return { error: e instanceof Error ? e.message : 'Could not update rules.' };
        }
      },
    }),
    [cancelMut, deliverMut, rulesMut],
  );
}
