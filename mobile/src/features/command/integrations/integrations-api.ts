/**
 * Maple's Financial Integrations, for its admins: the page (GET /api/v1/command/integrations/) and every control on
 * it. Each action answers with the API's refusal in its own words, or with what it did, and reloads the page when it
 * went through.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import type { IntegrationsLive } from '@/features/command/finance/IntegrationsViews';
import { api } from '@/lib/api/client';

import { exceptionOf } from './integrations-data';

const KEY = ['command', 'integrations'] as const;
const LOAD_FAILED = 'Could not load the integrations.';
const SEND_FAILED = 'That didn’t go through. Please try again.';

const problem = (error: unknown) => (error as { detail?: string } | undefined)?.detail ?? SEND_FAILED;

export function useMapleIntegrations() {
  return useQuery({
    queryKey: KEY,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/command/integrations/');
      if (error || !data) throw new Error(LOAD_FAILED);
      return data;
    },
  });
}

export type IntegrationActions = Omit<IntegrationsLive, 'today' | 'dayPrefix' | 'audit'>;

export function useIntegrationActions(): IntegrationActions {
  const client = useQueryClient();
  return useMemo<IntegrationActions>(() => {
    // Sends a request; a refusal comes back in the API's words, and anything that went through reloads the page.
    const send = async <T,>(answer: Promise<{ data?: T; error?: unknown; response: Response }>): Promise<{ error?: string; data?: T }> => {
      try {
        const { data, error, response } = await answer;
        if (error || !response.ok || !data) return { error: problem(error) };
        await client.invalidateQueries({ queryKey: KEY });
        return { data };
      } catch {
        return { error: SEND_FAILED };
      }
    };
    return {
      syncAll: async () => {
        const r = await send(api.POST('/api/v1/command/integrations/sync/'));
        return { error: r.error, records: r.data?.records, batches: r.data?.batches };
      },
      add: async (v) => (await send(api.POST('/api/v1/command/integrations/', { body: v }))).error,
      act: async (i, action, secret) => {
        const r = await send(api.POST('/api/v1/command/integrations/{code}/action/', { params: { path: { code: i.id } }, body: { action, secret } }));
        return { error: r.error, records: r.data?.records };
      },
      handle: async (e, action, note) => {
        const r = await send(api.POST('/api/v1/command/integrations/exceptions/{code}/', { params: { path: { code: e.id } }, body: { action, note } }));
        return { error: r.error, exception: r.data && exceptionOf(r.data) };
      },
      schedule: async (every) => (await send(api.POST('/api/v1/command/integrations/schedule/', { body: { every: every as '15 minutes' | '5 minutes' | '1 hour' } }))).error,
    };
  }, [client]);
}
