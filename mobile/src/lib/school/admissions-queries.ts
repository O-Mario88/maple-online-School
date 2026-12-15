/**
 * Admissions & Leads' calls to the Go API (/api/v1/schools/{school}/admissions/): a term's page, and what the school
 * does on it. Each action answers the API's refusal in its own words (or a plain "try again"), and reloads the page
 * when it went through.
 */
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { api } from '@/lib/api/client';

import type { ExportRow } from './admissions-design';
import type { Outcome } from './roster-import-queries';

const LOAD_FAILED = 'Could not load admissions.';
const SEND_FAILED = 'That didn’t go through. Please try again.';

const key = (school: number) => ['school', school, 'admissions'] as const;
const problem = (error: unknown) => (error as { detail?: string } | undefined)?.detail ?? SEND_FAILED;

/** A term's admissions page; the active term when term is null. */
export function useAdmissionsPage(school: number, term: number | null) {
  return useQuery({
    queryKey: [...key(school), term],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const query = term === null ? {} : { term };
      const { data, error } = await api.GET('/api/v1/schools/{school}/admissions/', { params: { path: { school }, query } });
      if (error || !data) throw new Error(LOAD_FAILED);
      return data;
    },
  });
}

export interface Exported {
  outcome: Outcome;
  rows: ExportRow[];
}

export interface AdmissionsActions {
  advance: (id: number) => Promise<Outcome>;
  exportInquiries: (purpose: string, term: number | null) => Promise<Exported>;
  createCampaign: (title: string, sub: string) => Promise<Outcome>;
}

export function useAdmissionsActions(school: number): AdmissionsActions {
  const client = useQueryClient();
  return useMemo<AdmissionsActions>(() => {
    const reload = () => client.invalidateQueries({ queryKey: key(school) });
    const run = async <T,>(call: () => Promise<{ error?: unknown; response: Response; data?: T }>, done: (data: T) => string): Promise<{ outcome: Outcome; data?: T }> => {
      try {
        const { error, response, data } = await call();
        if (error || !response.ok || data === undefined) return { outcome: { ok: false, detail: problem(error) } };
        await reload();
        return { outcome: { ok: true, detail: done(data) }, data };
      } catch {
        return { outcome: { ok: false, detail: SEND_FAILED } };
      }
    };
    const path = { path: { school } };
    return {
      advance: async (id) =>
        (await run(() => api.POST('/api/v1/schools/{school}/admissions/inquiries/{id}/advance/', { params: { path: { school, id } } }), (i) => `${i.name} moved to ${i.stage}.`)).outcome,
      exportInquiries: async (purpose, term) => {
        const body = term === null ? { purpose } : { purpose, term };
        const r = await run(
          () => api.POST('/api/v1/schools/{school}/admissions/exports/', { params: path, body }),
          (e) => `Exported ${e.count} inquiries for “${e.purpose}”. Logged under ${e.by}; contact details only where families authorised them.`,
        );
        return { outcome: r.outcome, rows: r.data?.rows ?? [] };
      },
      createCampaign: async (title, sub) =>
        (await run(() => api.POST('/api/v1/schools/{school}/admissions/campaigns/', { params: path, body: sub ? { title, sub } : { title } }), () => 'Campaign scheduled. It appears on your School Network profile once published.'))
          .outcome,
    };
  }, [client, school]);
}

/** A term's School Growth page; the active term when term is null. */
export function useGrowthPage(school: number, term: number | null) {
  return useQuery({
    queryKey: ['school', school, 'growth', term],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const query = term === null ? {} : { term };
      const { data, error } = await api.GET('/api/v1/schools/{school}/growth/', { params: { path: { school }, query } });
      if (error || !data) throw new Error('Could not load School Growth.');
      return data;
    },
  });
}
