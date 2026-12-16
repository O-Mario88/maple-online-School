/**
 * React Query hooks for Maple Command › Finance › Platform Financial Reports (/api/v1/command/reports/).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import type { GeneratedReport, ReportKind } from '@/features/command/logic/reports';
import { API_URL, session } from '@/lib/api/client';

import type { ApiGeneratedReport, ApiReportsPage } from './reports-data';

export const COMMAND_REPORTS_KEY = ['command', 'reports'] as const;

async function parseJson<T>(res: Response, fallback: string): Promise<T> {
  const body = (await res.json().catch(() => null)) as (T & { detail?: string }) | null;
  if (!res.ok || !body) throw new Error(body?.detail ?? fallback);
  return body;
}

export function useMapleReports() {
  return useQuery({
    queryKey: COMMAND_REPORTS_KEY,
    queryFn: async (): Promise<ApiReportsPage> => {
      const res = await session.fetch(new Request(`${API_URL}/api/v1/command/reports/`));
      return parseJson<ApiReportsPage>(res, 'Could not load financial reports.');
    },
    staleTime: 30_000,
  });
}

export function useReportActions() {
  const client = useQueryClient();

  const genMut = useMutation({
    mutationFn: async (v: { kind: ReportKind; period: string; format: string }) => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/command/reports/`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(v),
        }),
      );
      return parseJson<{ report: ApiGeneratedReport; page: ApiReportsPage }>(res, 'Could not generate financial report.');
    },
    onSuccess: (data) => client.setQueryData(COMMAND_REPORTS_KEY, data.page),
  });

  return useMemo(
    () => ({
      generate: async (
        kind: ReportKind,
        period: string,
        format: string,
      ): Promise<{ error?: string; report?: GeneratedReport }> => {
        try {
          const out = await genMut.mutateAsync({ kind, period, format });
          return {
            report: {
              id: out.report.id,
              kind: out.report.kind,
              period: out.report.period,
              by: out.report.by,
              at: out.report.at,
              entries: out.report.entries,
              checksum: out.report.checksum,
              headline: out.report.headline,
            },
          };
        } catch (e) {
          return { error: e instanceof Error ? e.message : 'Could not generate report.' };
        }
      },
    }),
    [genMut],
  );
}
