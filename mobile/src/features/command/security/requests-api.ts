/**
 * Maple's Data Requests register, for its admins: the requests and figures for a range
 * (GET /api/v1/command/security/requests/), and a request approved, rejected with a reason, sent back for more
 * information, or verified, each by the signed-in admin and linked into the audit log. A refusal is said in the API's
 * own words.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import { toast } from '@/lib/toast';

const KEY = ['command', 'security', 'requests'] as const;
export const LOAD_FAILED = 'Could not load the data requests.';
const SEND_FAILED = 'That didn’t go through. Please try again.';

type Days = { from: string; to: string } | null;
export type RequestAnswer = components['schemas']['PrivacyAnswer'];

const problem = (error: unknown) => (error as { detail?: string } | undefined)?.detail ?? SEND_FAILED;

/** The register for a range of days, or for its latest month while none is chosen. */
export function useRequestsPage(days: Days) {
  return useQuery({
    queryKey: [...KEY, days?.from ?? '', days?.to ?? ''],
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/command/security/requests/', { params: { query: days ?? {} } });
      if (error || !data) throw new Error(LOAD_FAILED);
      return data;
    },
  });
}

export function useRequestActions() {
  const client = useQueryClient();
  return useMemo(() => {
    /** The request's new state once the register has reloaded; null when refused. */
    const done = async (sent: Promise<{ data?: RequestAnswer; error?: unknown }>): Promise<RequestAnswer | null> => {
      const { data, error } = await sent;
      if (error || !data) {
        toast(problem(error));
        return null;
      }
      await client.invalidateQueries({ queryKey: KEY });
      return data;
    };
    const path = {
      approve: '/api/v1/command/security/requests/{ref}/approve/',
      reject: '/api/v1/command/security/requests/{ref}/reject/',
      info: '/api/v1/command/security/requests/{ref}/info/',
      verify: '/api/v1/command/security/requests/{ref}/verify/',
    } as const;
    const request = (ref: string) => ({ params: { path: { ref } } });
    return {
      approve: (ref: string) => done(api.POST(path.approve, request(ref))),
      reject: (ref: string, reason: string) => done(api.POST(path.reject, { ...request(ref), body: { reason } })),
      info: (ref: string, note: string) => done(api.POST(path.info, { ...request(ref), body: { note } })),
      verify: (ref: string, what: 'identity' | 'guardian') => done(api.POST(path.verify, { ...request(ref), body: { what } })),
    };
  }, [client]);
}
