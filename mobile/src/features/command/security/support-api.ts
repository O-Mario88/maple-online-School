/**
 * Maple's Support & Escalations desk, for its admins: the tickets and figures for a range
 * (GET /api/v1/command/security/support/), and a ticket escalated, noted, handed to the next on the team or closed with
 * its resolution, each by the signed-in admin and kept in its notes. A refusal is said in the API's own words.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { api } from '@/lib/api/client';
import { toast } from '@/lib/toast';

const KEY = ['command', 'security', 'support'] as const;
export const LOAD_FAILED = 'Could not load the support desk.';
const SEND_FAILED = 'That didn’t go through. Please try again.';

type Days = { from: string; to: string } | null;
type Changed = { ref: string; status: string; assignee: string };

const problem = (error: unknown) => (error as { detail?: string } | undefined)?.detail ?? SEND_FAILED;

/** The desk for a range of days, or for its latest month while none is chosen. */
export function useSupportPage(days: Days) {
  return useQuery({
    queryKey: [...KEY, days?.from ?? '', days?.to ?? ''],
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/command/security/support/', { params: { query: days ?? {} } });
      if (error || !data) throw new Error(LOAD_FAILED);
      return data;
    },
  });
}

export function useSupportActions() {
  const client = useQueryClient();
  return useMemo(() => {
    /** The ticket's new state once the desk has reloaded; null when refused. */
    const done = async (sent: Promise<{ data?: Changed; error?: unknown }>): Promise<Changed | null> => {
      const { data, error } = await sent;
      if (error || !data) {
        toast(problem(error));
        return null;
      }
      await client.invalidateQueries({ queryKey: KEY });
      return data;
    };
    const path = { escalate: '/api/v1/command/security/support/tickets/{ref}/escalate/', note: '/api/v1/command/security/support/tickets/{ref}/note/', reassign: '/api/v1/command/security/support/tickets/{ref}/reassign/', close: '/api/v1/command/security/support/tickets/{ref}/close/' } as const;
    const ticket = (ref: string) => ({ params: { path: { ref } } });
    return {
      escalate: (ref: string, level: 'L2' | 'Trust & Safety') => done(api.POST(path.escalate, { ...ticket(ref), body: { level } })),
      note: (ref: string, note: string) => done(api.POST(path.note, { ...ticket(ref), body: { note } })),
      reassign: (ref: string) => done(api.POST(path.reassign, ticket(ref))),
      close: (ref: string, resolution: string) => done(api.POST(path.close, { ...ticket(ref), body: { resolution } })),
    };
  }, [client]);
}
