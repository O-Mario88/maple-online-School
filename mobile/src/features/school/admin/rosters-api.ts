import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { API_URL, session } from '@/lib/api/client';

import type { ApiSchoolRostersResponse, RosterStatus } from './rosters-data';

const BASE = '/api/v1/institutions/rosters/';
export const SCHOOL_ROSTERS_KEY = ['institutions', 'rosters'] as const;

async function rosterFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
  };
  const res = await session.fetch(new Request(`${API_URL}${path}`, { ...init, headers }));
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const err = (await res.json()) as { detail?: string };
      if (err?.detail) msg = err.detail;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

export function useSchoolRosters(audience = 'Students') {
  return useQuery<ApiSchoolRostersResponse>({
    queryKey: [...SCHOOL_ROSTERS_KEY, audience],
    queryFn: () => rosterFetch<ApiSchoolRostersResponse>(`${BASE}?audience=${encodeURIComponent(audience)}`),
  });
}

export function useAddRosterRow() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { audience: string; first: string; last: string; cls: string; dob: string; gender: string; phone: string; email: string }) =>
      rosterFetch(`${BASE}rows/`, { method: 'POST', body: JSON.stringify(input) }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: SCHOOL_ROSTERS_KEY });
    },
  });
}

export function useUpdateRosterRow() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: number; patch: { email?: string; status?: RosterStatus; first?: string; last?: string; cls?: string } }) =>
      rosterFetch(`${BASE}rows/${id}/`, { method: 'PATCH', body: JSON.stringify(patch) }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: SCHOOL_ROSTERS_KEY });
    },
  });
}

export function useRemoveRosterRows() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ids: number[]) => rosterFetch<{ removed: number }>(`${BASE}rows/remove/`, { method: 'POST', body: JSON.stringify({ ids }) }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: SCHOOL_ROSTERS_KEY });
    },
  });
}

export function useImportRosterRows() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ audience, ids }: { audience: string; ids: number[] }) =>
      rosterFetch<{ imported: number }>(`${BASE}import/`, { method: 'POST', body: JSON.stringify({ audience, ids }) }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: SCHOOL_ROSTERS_KEY });
    },
  });
}

export function useDispatchRosterCodes() {
  return useMutation({
    mutationFn: ({ channel, count }: { channel: 'qr' | 'sms'; count: number }) =>
      rosterFetch<{ channel: string; count: number }>(`${BASE}dispatch-codes/`, { method: 'POST', body: JSON.stringify({ channel, count }) }),
  });
}
