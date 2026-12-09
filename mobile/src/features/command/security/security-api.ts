/**
 * Maple's Security dashboard, for its admins: the page for a range (GET /api/v1/command/security/) and what an admin
 * does on it: contain or resolve a cross-tenant alert, and run the tenant audit. Each says what the API answered,
 * its refusal in its own words, and reloads the page when it went through.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { api } from '@/lib/api/client';
import { toast } from '@/lib/toast';

import { auditLine } from './security-data';

const KEY = ['command', 'security'] as const;
export const LOAD_FAILED = 'Could not load the Security dashboard.';
const SEND_FAILED = 'That didn’t go through. Please try again.';

const problem = (error: unknown) => (error as { detail?: string } | undefined)?.detail ?? SEND_FAILED;

/** The dashboard for a range of days, or for the latest event's month while none is chosen. */
export function useSecurityPage(days: { from: string; to: string } | null) {
  return useQuery({
    queryKey: [...KEY, days?.from ?? '', days?.to ?? ''],
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/command/security/', { params: { query: days ?? {} } });
      if (error || !data) throw new Error(LOAD_FAILED);
      return data;
    },
  });
}

export function useSecurityActions() {
  const client = useQueryClient();
  return useMemo(() => {
    const reload = () => client.invalidateQueries({ queryKey: KEY });
    return {
      advance: async (ref: string, note?: string) => {
        const { data, error } = await api.POST('/api/v1/command/security/alerts/{ref}/advance/', { params: { path: { ref } }, body: note ? { note } : {} });
        if (error || !data) return toast(problem(error));
        toast(`${data.ref} ${data.status === 'Resolved' ? 'resolved' : 'contained'}. Your name is in its trail.`);
        await reload();
      },
      runAudit: async () => {
        const { data, error } = await api.POST('/api/v1/command/security/rls/run/');
        if (error || !data) return toast(problem(error));
        toast(auditLine(data));
        await reload();
      },
    };
  }, [client]);
}
