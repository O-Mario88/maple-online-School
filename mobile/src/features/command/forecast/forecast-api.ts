/**
 * React Query hooks for Maple Command › Finance › Financial Forecasting & Treasury Planning
 * (`/api/v1/command/forecast/`).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { API_URL, session } from '@/lib/api/client';

import type { ApiForecastPage, ApiForecastRun } from './forecast-data';

export const FORECAST_KEY = ['command', 'forecast'] as const;

async function parseJson<T>(res: Response, fallback: string): Promise<T> {
  const body = (await res.json().catch(() => null)) as (T & { detail?: string }) | null;
  if (!res.ok || !body) throw new Error(body?.detail ?? fallback);
  return body;
}

export function useMapleForecast() {
  return useQuery({
    queryKey: FORECAST_KEY,
    queryFn: async (): Promise<ApiForecastPage> => {
      const res = await session.fetch(new Request(`${API_URL}/api/v1/command/forecast/`));
      return parseJson<ApiForecastPage>(res, 'Could not load financial forecast.');
    },
    staleTime: 30_000,
  });
}

export function useForecastActions() {
  const client = useQueryClient();

  const customMut = useMutation({
    mutationFn: async (v: { revPct: number; fixedPct: number }) => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/command/forecast/custom-scenario/`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ rev_pct: v.revPct, fixed_pct: v.fixedPct }),
        }),
      );
      return parseJson<ApiForecastPage>(res, 'Could not save custom scenario.');
    },
    onSuccess: (page) => client.setQueryData(FORECAST_KEY, page),
  });

  const assumeMut = useMutation({
    mutationFn: async (collectedPct: number) => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/command/forecast/assumptions/`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ collected_pct: collectedPct }),
        }),
      );
      return parseJson<ApiForecastPage>(res, 'Could not save cash assumptions.');
    },
    onSuccess: (page) => client.setQueryData(FORECAST_KEY, page),
  });

  const runMut = useMutation({
    mutationFn: async (scenarioKey: 'base' | 'high' | 'low' | 'custom') => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/command/forecast/runs/`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ scenario_key: scenarioKey }),
        }),
      );
      return parseJson<{ run: ApiForecastRun; page: ApiForecastPage }>(res, 'Could not run forecast.');
    },
    onSuccess: (out) => client.setQueryData(FORECAST_KEY, out.page),
  });

  return useMemo(
    () => ({
      saveCustomScenario: async (revPct: number, fixedPct: number): Promise<string | undefined> => {
        try {
          await customMut.mutateAsync({ revPct, fixedPct });
          return undefined;
        } catch (err) {
          return err instanceof Error ? err.message : 'Could not save custom scenario.';
        }
      },
      saveAssumptions: async (collectedPct: number): Promise<string | undefined> => {
        try {
          await assumeMut.mutateAsync(collectedPct);
          return undefined;
        } catch (err) {
          return err instanceof Error ? err.message : 'Could not save cash assumptions.';
        }
      },
      runForecast: async (scenarioKey: 'base' | 'high' | 'low' | 'custom'): Promise<{ run?: ApiForecastRun; error?: string }> => {
        try {
          const out = await runMut.mutateAsync(scenarioKey);
          return { run: out.run };
        } catch (err) {
          return { error: err instanceof Error ? err.message : 'Could not run forecast.' };
        }
      },
    }),
    [customMut, assumeMut, runMut],
  );
}
