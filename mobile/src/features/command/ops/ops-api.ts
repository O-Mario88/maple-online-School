/**
 * Maple's System Operations, for its admins: the page for a window (GET /api/v1/command/ops/) and what an admin does
 * on it: move an incident to its next step, and requeue the failed jobs. Each answers with the API's refusal, if any,
 * in its own words, and reloads the page when it went through.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { api } from '@/lib/api/client';
import { toast } from '@/lib/toast';

import type { OpsApi } from './ops-sample';

const KEY = ['command', 'ops'] as const;
export const LOAD_FAILED = 'Could not load System Operations.';
const SEND_FAILED = 'That didn’t go through. Please try again.';

const problem = (error: unknown) => (error as { detail?: string } | undefined)?.detail ?? SEND_FAILED;

export function useOpsPage(window: OpsApi['window']) {
  return useQuery({
    queryKey: [...KEY, window],
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/command/ops/', { params: { query: { window } } });
      if (error || !data) throw new Error(LOAD_FAILED);
      return data;
    },
  });
}

export function useOpsActions() {
  const client = useQueryClient();
  return useMemo(() => {
    const reload = () => client.invalidateQueries({ queryKey: KEY });
    return {
      /** Moves an incident on; answers the API's refusal, if any. */
      advance: async (ref: string): Promise<string | undefined> => {
        const { data, error } = await api.POST('/api/v1/command/ops/incidents/{ref}/advance/', { params: { path: { ref } } });
        if (error || !data) {
          const said = problem(error);
          toast(said);
          return said;
        }
        toast(`${data.ref}: ${data.status}. Your name is in its timeline.`);
        await reload();
        return undefined;
      },
      retry: async () => {
        const { data, error } = await api.POST('/api/v1/command/ops/jobs/retry/');
        if (error || !data) return toast(problem(error));
        toast(`${data.requeued} failed jobs requeued; ${data.pending.toLocaleString('en-US')} now pending.`);
        await reload();
      },
    };
  }, [client]);
}
