/**
 * The post-class register on the Go API: GET /api/v1/teacher/attendance/ (a session, or the teacher's latest class),
 * the teacher's changes (PUT .../{session}/), which answer with the register as saved, and its CSV report.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { api } from '@/lib/api/client';

import type { RegisterChange } from './attendance-data';

const KEY = ['teacher', 'attendance'] as const;
const LOAD_FAILED = 'Could not load the register.';
const SEND_FAILED = 'That didn’t go through. Please try again.';

const problem = (error: unknown) => (error as { detail?: string } | undefined)?.detail ?? SEND_FAILED;

export function useClassRegister(session: number | null) {
  return useQuery({
    queryKey: [...KEY, session ?? 'latest'],
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/teacher/attendance/', { params: { query: session ? { session } : {} } });
      if (error || !data) throw new Error(LOAD_FAILED);
      return data;
    },
  });
}

/** What the class left besides its register, read once one of the panels that shows it is open. */
export function useClassReview(session: number | undefined, enabled: boolean) {
  return useQuery({
    queryKey: [...KEY, 'review', session],
    enabled: enabled && session !== undefined,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/teacher/attendance/{session}/review/', { params: { path: { session: session ?? 0 } } });
      if (error || !data) throw new Error('Could not load this part of the class.');
      return data;
    },
  });
}

export interface RegisterActions {
  /** Puts a recording with the lesson by its web address; answers why not, or nothing when it did. */
  addRecording: (lesson: number, url: string, seconds: number) => Promise<string | undefined>;
  /** Saves the changes; answers the API's refusal in its own words, or nothing when they were kept. */
  save: (session: number, changes: RegisterChange[]) => Promise<string | undefined>;
  report: (session: number) => Promise<{ error?: string; data?: ArrayBuffer }>;
}

export function useRegisterActions(): RegisterActions {
  const client = useQueryClient();
  return useMemo<RegisterActions>(
    () => ({
      save: async (session, changes) => {
        try {
          const { data, error } = await api.PUT('/api/v1/teacher/attendance/{session}/', { params: { path: { session } }, body: { changes } });
          if (error || !data) return problem(error);
          await client.invalidateQueries({ queryKey: KEY });
          return undefined;
        } catch {
          return SEND_FAILED;
        }
      },
      addRecording: async (lesson, url, seconds) => {
        try {
          const { error } = await api.POST('/api/v1/lessons/lesson-recording/', { body: { lesson, url, duration: seconds } });
          if (error) return problem(error);
          await client.invalidateQueries({ queryKey: KEY });
          return undefined;
        } catch {
          return SEND_FAILED;
        }
      },
      report: async (session) => {
        try {
          const { data, error, response } = await api.GET('/api/v1/teacher/attendance/{session}/report/', {
            params: { path: { session } },
            parseAs: 'arrayBuffer',
          });
          if (error || !response.ok || !data) return { error: problem(error) };
          return { data };
        } catch {
          return { error: SEND_FAILED };
        }
      },
    }),
    [client],
  );
}
