import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { API_URL, session } from '@/lib/api/client';

export type SchoolWorkspaceModule =
  | 'attendance'
  | 'timetable'
  | 'report_cards'
  | 'library'
  | 'ledger'
  | 'accounting'
  | 'admissions'
  | 'growth'
  | 'profile'
  | 'subscription'
  | 'onboarding';

export interface ApiWorkspaceMe {
  name: string;
  role: string;
  avatar: string;
  initial: string;
  notifications: number;
}

export interface ApiSchoolWorkspaceResponse {
  institution_id: number;
  module: SchoolWorkspaceModule;
  me: ApiWorkspaceMe;
  section: Record<string, unknown>;
  shared: Record<string, unknown>;
  live_records: Record<string, unknown>[];
}

const BASE = '/api/v1/institutions/workspace/';

export const workspaceKey = (module: SchoolWorkspaceModule) => ['institutions', 'workspace', module] as const;

async function wsFetch<T>(path: string, init?: RequestInit): Promise<T> {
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
  return (await res.json()) as T;
}

export function useSchoolWorkspace(module: SchoolWorkspaceModule) {
  return useQuery<ApiSchoolWorkspaceResponse>({
    queryKey: workspaceKey(module),
    queryFn: () => wsFetch<ApiSchoolWorkspaceResponse>(`${BASE}${module}/`),
  });
}

export function putSchoolWorkspaceSection(module: SchoolWorkspaceModule, section: Record<string, unknown>): Promise<ApiSchoolWorkspaceResponse> {
  return wsFetch<ApiSchoolWorkspaceResponse>(`${BASE}${module}/`, {
    method: 'PUT',
    body: JSON.stringify({ section }),
  });
}

export function postSchoolAction(actionPath: string, payload: Record<string, unknown>): Promise<Record<string, unknown>> {
  return wsFetch<Record<string, unknown>>(actionPath, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function useSaveSchoolWorkspace(module: SchoolWorkspaceModule) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (section: Record<string, unknown>) => putSchoolWorkspaceSection(module, section),
    onSuccess: (saved) => {
      qc.setQueryData(workspaceKey(module), saved);
    },
  });
}

export function useSchoolAction(actionPath: string, invalidateModule: SchoolWorkspaceModule) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: Record<string, unknown>) => postSchoolAction(actionPath, payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: workspaceKey(invalidateModule) });
    },
  });
}

/**
 * Recursively resolves every "/api/v1/site/assets/..." string returned by the Go API
 * into `{ uri: `${apiUrl}${path}` }` so expo-image / Maple `<Image />` renders it natively
 * on web, iOS, and Android.
 */
export function resolveWorkspaceAssets<T>(value: T, apiUrl: string): T {
  const base = apiUrl.replace(/\/+$/, '');
  const walk = (node: unknown): unknown => {
    if (typeof node === 'string') {
      if (node.startsWith('/api/v1/site/assets/')) {
        return { uri: `${base}${node}` };
      }
      return node;
    }
    if (Array.isArray(node)) {
      return node.map(walk);
    }
    if (node !== null && typeof node === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
        out[k] = walk(v);
      }
      return out;
    }
    return node;
  };
  return walk(value) as T;
}

/**
 * Adapts a live Go workspace response into the exact School Admin page prop shape
 * expected by the approved design views (`{ me, ROLE_TONE, SUBJECT_TONE, ..., [propKey]: section }`).
 */
export function adaptWorkspaceAdmin<T>(resp: ApiSchoolWorkspaceResponse, propKey: string, apiUrl: string): T {
  const shared = resolveWorkspaceAssets(resp.shared ?? {}, apiUrl);
  const section = resolveWorkspaceAssets(resp.section ?? {}, apiUrl);
  const meAvatar = resolveWorkspaceAssets(resp.me.avatar, apiUrl);
  return {
    ...shared,
    me: {
      name: resp.me.name,
      role: resp.me.role || 'School Administrator',
      avatar: meAvatar || undefined,
      initial: resp.me.initial || 'A',
      notifications: resp.me.notifications,
    },
    [propKey]: section,
  } as T;
}
