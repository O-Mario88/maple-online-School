/**
 * Maple's Audit Logs, for its admins: the log for a range (GET /api/v1/command/security/audit/), seeing it unmasked
 * and recording an export (each needs a reason and is itself recorded in the log), and checking its chain. A refusal
 * is said in the API's own words.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { api } from '@/lib/api/client';
import { toast } from '@/lib/toast';

import type { AuditApi } from './audit-sample';

const KEY = ['command', 'security', 'audit'] as const;
export const LOAD_FAILED = 'Could not load the audit log.';
const SEND_FAILED = 'That didn’t go through. Please try again.';

type Days = { from: string; to: string } | null;
export type AuditCheck = { ok: boolean; count: number; last_hash: string; broken_at: string };

const problem = (error: unknown) => (error as { detail?: string } | undefined)?.detail ?? SEND_FAILED;

/** The log for a range of days, or for the latest event's month while none is chosen. */
export function useAuditPage(days: Days) {
  return useQuery({
    queryKey: [...KEY, days?.from ?? '', days?.to ?? ''],
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/command/security/audit/', { params: { query: days ?? {} } });
      if (error || !data) throw new Error(LOAD_FAILED);
      return data;
    },
  });
}

export function useAuditActions() {
  const client = useQueryClient();
  return useMemo(() => {
    const reload = () => client.invalidateQueries({ queryKey: KEY });
    return {
      /** The range's log unmasked, once the reason is recorded; null when refused. */
      reveal: async (days: Days, reason: string): Promise<AuditApi | null> => {
        const { data, error } = await api.POST('/api/v1/command/security/audit/unmask/', { params: { query: days ?? {} }, body: { reason } });
        if (error || !data) {
          toast(problem(error));
          return null;
        }
        return data;
      },
      /** Records an export of this many events; false when refused. */
      recordExport: async (reason: string, count: number): Promise<boolean> => {
        const { data, error } = await api.POST('/api/v1/command/security/audit/export/', { body: { reason, count } });
        if (error || !data) {
          toast(problem(error));
          return false;
        }
        await reload();
        return true;
      },
      verify: async (): Promise<AuditCheck | null> => {
        const { data, error } = await api.GET('/api/v1/command/security/audit/verify/');
        if (error || !data) {
          toast(problem(error));
          return null;
        }
        return data;
      },
    };
  }, [client]);
}
