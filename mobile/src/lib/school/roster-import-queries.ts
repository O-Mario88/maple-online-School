/**
 * The Roster Manager's calls to the Go API (/api/v1/schools/{school}/roster-imports/): the page, and what the school
 * does on it. Each action answers the API's refusal in its own words (or a plain "try again"), and reloads the page
 * when it went through.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { api, API_URL, session } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import { addFile } from '@/lib/form-file';

import { learnersKey } from './learners';

const LOAD_FAILED = 'Could not load the roster.';
const SEND_FAILED = 'That didn’t go through. Please try again.';

type Audience = components['schemas']['RosterImport']['audience'];
export type ClaimCard = NonNullable<components['schemas']['RosterClaimCodes']['codes']>[number];

/** What an action answers: the API's words for what happened, or why it didn't. */
export interface Outcome {
  ok: boolean;
  detail: string;
}

const key = (school: number) => ['school', school, 'roster-imports'] as const;
const problem = (error: unknown) => (error as { detail?: string } | undefined)?.detail ?? SEND_FAILED;

export function useRosterPage(school: number) {
  return useQuery({
    queryKey: key(school),
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/schools/{school}/roster-imports/', { params: { path: { school } } });
      if (error || !data) throw new Error(LOAD_FAILED);
      return data;
    },
  });
}

export interface RosterActions {
  upload: (audience: Audience, file: { blob: Blob; name: string }) => Promise<Outcome>;
  addRow: (audience: Audience, fields: Record<string, string>) => Promise<Outcome>;
  setMapping: (id: number, mapping: readonly string[]) => Promise<Outcome>;
  resetMapping: (id: number) => Promise<Outcome>;
  fixRow: (id: number, n: number, fixes: Record<string, string>) => Promise<Outcome>;
  remove: (id: number, rows: readonly number[]) => Promise<Outcome>;
  importRows: (id: number, rows: readonly number[]) => Promise<Outcome>;
  claimCodes: (id: number, send: 'print' | 'sms', rows: readonly number[]) => Promise<{ outcome: Outcome; codes: ClaimCard[] }>;
}

interface Sent {
  error?: unknown;
  response: Response;
  data?: unknown;
}

const detailOf = (data: unknown) => (data as { detail?: string } | undefined)?.detail;

export function useRosterActions(school: number): RosterActions {
  const client = useQueryClient();
  return useMemo<RosterActions>(() => {
    // An import adds learners to the school's list too (lib/school/learners).
    const reload = () => Promise.all([client.invalidateQueries({ queryKey: key(school) }), client.invalidateQueries({ queryKey: learnersKey(school) })]);
    // Runs a call; a refusal or a network failure becomes the words to show, success the API's (or done).
    const run = async (call: () => Promise<Sent>, done: string): Promise<Outcome> => {
      try {
        const { error, response, data } = await call();
        if (error || !response.ok) return { ok: false, detail: problem(error) };
        await reload();
        return { ok: true, detail: detailOf(data) ?? done };
      } catch {
        return { ok: false, detail: SEND_FAILED };
      }
    };
    const path = (id: number) => ({ path: { school, id } });
    return {
      upload: (audience, file) =>
        run(async () => {
          const form = new FormData();
          form.append('audience', audience);
          addFile(form, 'file', file.blob, file.name);
          const url = `${API_URL.replace(/\/+$/, '')}/api/v1/schools/${school}/roster-imports/`;
          const response = await session.fetch(new Request(url, { method: 'POST', body: form }));
          const error: unknown = response.ok ? undefined : await response.json().catch(() => ({}));
          return { error, response };
        }, `${file.name} is ready to check.`),
      addRow: (audience, fields) =>
        run(() => api.POST('/api/v1/schools/{school}/roster-imports/rows/', { params: { path: { school } }, body: { audience, fields } }), 'Added to this import.'),
      setMapping: (id, mapping) =>
        run(() => api.PUT('/api/v1/schools/{school}/roster-imports/{id}/mapping/', { params: path(id), body: { mapping: [...mapping] } }), 'Mapping saved.'),
      resetMapping: (id) =>
        run(() => api.PUT('/api/v1/schools/{school}/roster-imports/{id}/mapping/', { params: path(id), body: { reset: true } }), 'Mapping reset to the columns we detected.'),
      fixRow: (id, n, fixes) =>
        run(() => api.PATCH('/api/v1/schools/{school}/roster-imports/{id}/rows/{n}/', { params: { path: { school, id, n } }, body: { fixes } }), 'Row updated.'),
      remove: (id, rows) => run(() => api.POST('/api/v1/schools/{school}/roster-imports/{id}/remove/', { params: path(id), body: { rows: [...rows] } }), 'Removed.'),
      importRows: (id, rows) => run(() => api.POST('/api/v1/schools/{school}/roster-imports/{id}/import/', { params: path(id), body: { rows: [...rows] } }), 'Imported.'),
      claimCodes: async (id, send, rows) => {
        let codes: ClaimCard[] = [];
        const outcome = await run(async () => {
          const sent = await api.POST('/api/v1/schools/{school}/roster-imports/{id}/claim-codes/', { params: path(id), body: { send, rows: [...rows] } });
          codes = sent.data?.codes ?? [];
          return sent;
        }, 'Done.');
        return { outcome, codes };
      },
    };
  }, [client, school]);
}
