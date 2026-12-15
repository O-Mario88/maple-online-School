import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { API_URL, session } from '@/lib/api/client';

import type { ApiSchoolSettingsResponse } from './settings-data';

const BASE = '/api/v1/institutions/settings/';
export const SCHOOL_SETTINGS_KEY = ['institutions', 'settings'] as const;

async function settingsFetch<T>(path: string, init?: RequestInit): Promise<T> {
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
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export function useSchoolSettings() {
  return useQuery<ApiSchoolSettingsResponse>({
    queryKey: SCHOOL_SETTINGS_KEY,
    queryFn: () => settingsFetch<ApiSchoolSettingsResponse>(BASE),
  });
}

export function useAddStaffUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { name: string; email: string; role: string }) =>
      settingsFetch(`${BASE}users/`, { method: 'POST', body: JSON.stringify(input) }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: SCHOOL_SETTINGS_KEY });
    },
  });
}

export function useUpdateStaffUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: number; patch: { role?: string; status?: string } }) =>
      settingsFetch(`${BASE}users/${id}/`, { method: 'PATCH', body: JSON.stringify(patch) }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: SCHOOL_SETTINGS_KEY });
    },
  });
}

export function useDeleteStaffUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => settingsFetch<void>(`${BASE}users/${id}/`, { method: 'DELETE' }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: SCHOOL_SETTINGS_KEY });
    },
  });
}

export function useToggleRolePermission() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { role: string; area: string; label: string; allowed: boolean }) =>
      settingsFetch(`${BASE}permissions/`, { method: 'PUT', body: JSON.stringify(input) }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: SCHOOL_SETTINGS_KEY });
    },
  });
}

export function useUpdateSchoolProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: {
      school_name?: string;
      curriculum_label?: string;
      address?: string;
      time_zone?: string;
      languages?: string;
      data_retention?: string;
      payment_method?: string;
    }) => settingsFetch(`${BASE}profile/`, { method: 'PATCH', body: JSON.stringify(patch) }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: SCHOOL_SETTINGS_KEY });
    },
  });
}
