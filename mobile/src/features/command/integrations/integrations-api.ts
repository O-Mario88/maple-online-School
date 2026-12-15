/**
 * React Query hooks for Maple Command › Finance › Financial Integrations (`/api/v1/command/integrations/`).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { API_URL, session } from '@/lib/api/client';
import type { IntegrationType } from '@/mock/command-center/pf-ops';

import type { ApiIntegrationItem, ApiIntegrationsPage } from './integrations-data';

export const INTEGRATIONS_KEY = ['command', 'integrations'] as const;

async function parseJson<T>(res: Response, fallback: string): Promise<T> {
  const body = (await res.json().catch(() => null)) as (T & { detail?: string }) | null;
  if (!res.ok || !body) throw new Error(body?.detail ?? fallback);
  return body;
}

export function useMapleIntegrations() {
  return useQuery({
    queryKey: INTEGRATIONS_KEY,
    queryFn: async (): Promise<ApiIntegrationsPage> => {
      const res = await session.fetch(new Request(`${API_URL}/api/v1/command/integrations/`));
      return parseJson<ApiIntegrationsPage>(res, 'Could not load financial integrations.');
    },
    staleTime: 30_000,
  });
}

export function useIntegrationActions() {
  const client = useQueryClient();

  const createMut = useMutation({
    mutationFn: async (input: { name: string; type: IntegrationType; entity: string; secret: string }) => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/command/integrations/`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input),
        }),
      );
      return parseJson<{ integration: ApiIntegrationItem; page: ApiIntegrationsPage }>(res, 'Could not connect integration.');
    },
    onSuccess: (out) => client.setQueryData(INTEGRATIONS_KEY, out.page),
  });

  const syncMut = useMutation({
    mutationFn: async (refId?: string) => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/command/integrations/sync/`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ref_id: refId ?? '' }),
        }),
      );
      return parseJson<{ synced_count: number; accepted: number; duplicates: number; page: ApiIntegrationsPage }>(res, 'Could not sync integrations.');
    },
    onSuccess: (out) => client.setQueryData(INTEGRATIONS_KEY, out.page),
  });

  const statusMut = useMutation({
    mutationFn: async (input: { refId: string; status: 'Connected' | 'Paused' }) => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/command/integrations/${encodeURIComponent(input.refId)}/status/`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: input.status }),
        }),
      );
      return parseJson<{ page: ApiIntegrationsPage }>(res, 'Could not update integration status.');
    },
    onSuccess: (out) => client.setQueryData(INTEGRATIONS_KEY, out.page),
  });

  const rotateMut = useMutation({
    mutationFn: async (refId: string) => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/command/integrations/${encodeURIComponent(refId)}/rotate/`, {
          method: 'POST',
        }),
      );
      return parseJson<{ integration: ApiIntegrationItem; page: ApiIntegrationsPage }>(res, 'Could not rotate credential.');
    },
    onSuccess: (out) => client.setQueryData(INTEGRATIONS_KEY, out.page),
  });

  const exceptionMut = useMutation({
    mutationFn: async (input: { refId: string; action: 'review' | 'resolve' | 'retry'; note?: string }) => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/command/integrations/exceptions/${encodeURIComponent(input.refId)}/action/`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: input.action, note: input.note ?? '' }),
        }),
      );
      return parseJson<{ message: string; page: ApiIntegrationsPage }>(res, 'Could not update exception.');
    },
    onSuccess: (out) => client.setQueryData(INTEGRATIONS_KEY, out.page),
  });

  const scheduleMut = useMutation({
    mutationFn: async (every: string) => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/command/integrations/schedule/`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ every }),
        }),
      );
      return parseJson<{ page: ApiIntegrationsPage }>(res, 'Could not update sync schedule.');
    },
    onSuccess: (out) => client.setQueryData(INTEGRATIONS_KEY, out.page),
  });

  const healthMut = useMutation({
    mutationFn: async () => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/command/integrations/health/`, {
          method: 'POST',
        }),
      );
      return parseJson<{ summary: string; page: ApiIntegrationsPage }>(res, 'Could not run integration health check.');
    },
    onSuccess: (out) => client.setQueryData(INTEGRATIONS_KEY, out.page),
  });

  return useMemo(
    () => ({
      createIntegration: async (input: { name: string; type: IntegrationType; entity: string; secret: string }): Promise<{ secret?: string; error?: string }> => {
        try {
          const out = await createMut.mutateAsync(input);
          return { secret: out.integration.secret };
        } catch (err) {
          return { error: err instanceof Error ? err.message : 'Could not connect integration.' };
        }
      },
      syncIntegrations: async (refId?: string): Promise<{ syncedCount?: number; accepted?: number; duplicates?: number; error?: string }> => {
        try {
          const out = await syncMut.mutateAsync(refId);
          return { syncedCount: out.synced_count, accepted: out.accepted, duplicates: out.duplicates };
        } catch (err) {
          return { error: err instanceof Error ? err.message : 'Could not sync integrations.' };
        }
      },
      updateStatus: async (refId: string, status: 'Connected' | 'Paused'): Promise<{ error?: string }> => {
        try {
          await statusMut.mutateAsync({ refId, status });
          return {};
        } catch (err) {
          return { error: err instanceof Error ? err.message : 'Could not update integration status.' };
        }
      },
      rotateCredential: async (refId: string): Promise<{ secret?: string; error?: string }> => {
        try {
          const out = await rotateMut.mutateAsync(refId);
          return { secret: out.integration.secret };
        } catch (err) {
          return { error: err instanceof Error ? err.message : 'Could not rotate credential.' };
        }
      },
      actOnException: async (refId: string, action: 'review' | 'resolve' | 'retry', note?: string): Promise<{ message?: string; error?: string }> => {
        try {
          const out = await exceptionMut.mutateAsync({ refId, action, note });
          return { message: out.message };
        } catch (err) {
          return { error: err instanceof Error ? err.message : 'Could not update exception.' };
        }
      },
      updateSchedule: async (every: string): Promise<{ error?: string }> => {
        try {
          await scheduleMut.mutateAsync(every);
          return {};
        } catch (err) {
          return { error: err instanceof Error ? err.message : 'Could not update sync schedule.' };
        }
      },
      healthCheck: async (): Promise<{ summary?: string; error?: string }> => {
        try {
          const out = await healthMut.mutateAsync();
          return { summary: out.summary };
        } catch (err) {
          return { error: err instanceof Error ? err.message : 'Could not run integration health check.' };
        }
      },
    }),
    [createMut, syncMut, statusMut, rotateMut, exceptionMut, scheduleMut, healthMut],
  );
}
