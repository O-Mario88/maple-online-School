import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { API_URL, session } from '@/lib/api/client';

import type { ApiHomeChildProfile, ApiParentHomeResponse } from './home-data';
import { PARENT_SETTINGS_KEY } from './settings/settings-api';

const BASE = '/api/v1/family/home/';
export const PARENT_HOME_KEY = ['family', 'home'] as const;

async function homeFetch<T>(path: string, init?: RequestInit): Promise<T> {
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

export function useParentHome() {
  return useQuery<ApiParentHomeResponse>({
    queryKey: PARENT_HOME_KEY,
    queryFn: () => homeFetch<ApiParentHomeResponse>(BASE),
  });
}

export function useClaimParentHomeChild() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (token: string) =>
      homeFetch<ApiHomeChildProfile>(`${BASE}claim/`, {
        method: 'POST',
        body: JSON.stringify({ token }),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: PARENT_HOME_KEY });
      void qc.invalidateQueries({ queryKey: PARENT_SETTINGS_KEY });
    },
  });
}
