import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { API_URL, session } from '@/lib/api/client';

import type { ApiParentPreferences, ApiParentSettingsResponse, ApiPortalGuardian } from './settings-data';

const BASE = '/api/v1/family/settings/';
export const PARENT_SETTINGS_KEY = ['family', 'settings'] as const;

async function authFetch<T>(path: string, init?: RequestInit): Promise<T> {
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
      // ignore non-json error body
    }
    throw new Error(msg);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export function useParentSettings() {
  return useQuery<ApiParentSettingsResponse>({
    queryKey: PARENT_SETTINGS_KEY,
    queryFn: () => authFetch<ApiParentSettingsResponse>(BASE),
  });
}

export function useSaveParentPreferences() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (prefs: ApiParentPreferences) =>
      authFetch<ApiParentPreferences>(`${BASE}preferences/`, {
        method: 'PUT',
        body: JSON.stringify(prefs),
      }),
    onSuccess: (saved) => {
      qc.setQueryData<ApiParentSettingsResponse>(PARENT_SETTINGS_KEY, (prev) => (prev ? { ...prev, preferences: saved } : prev));
    },
  });
}

export function useUpdateParentAccount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: { name?: string; phone?: string }) =>
      authFetch<{ name: string; email: string; phone: string }>(`${BASE}account/`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: PARENT_SETTINGS_KEY });
    },
  });
}

export function useAddGuardian() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { name: string; role: string; contact: string; access: 'Full Access' | 'View Only' }) =>
      authFetch<ApiPortalGuardian>(`${BASE}guardians/`, {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: PARENT_SETTINGS_KEY });
    },
  });
}

export function useUpdateGuardian() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: number; patch: { access?: 'Full Access' | 'View Only'; role?: string } }) =>
      authFetch<ApiPortalGuardian>(`${BASE}guardians/${id}/`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: PARENT_SETTINGS_KEY });
    },
  });
}

export function useDeleteGuardian() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) =>
      authFetch<void>(`${BASE}guardians/${id}/`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: PARENT_SETTINGS_KEY });
    },
  });
}
