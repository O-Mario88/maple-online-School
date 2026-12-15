import { useQuery } from '@tanstack/react-query';

import { API_URL, session } from '@/lib/api/client';

export type LearnerWorkspaceModule =
  | 'assignment_work'
  | 'assignment_feedback'
  | 'passport'
  | 'projects'
  | 'shorts'
  | 'squads';

export interface ApiLearnerWorkspaceResponse {
  learner_id: number;
  module: LearnerWorkspaceModule;
  avatar: string;
  home: Record<string, unknown>;
  section: Record<string, unknown>;
  live_records: Record<string, unknown>[];
}

const BASE = '/api/v1/learner/workspace/';

export const learnerWorkspaceKey = (module: LearnerWorkspaceModule) => ['learner', 'workspace', module] as const;

async function lwFetch<T>(path: string, init?: RequestInit): Promise<T> {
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

export function useLearnerWorkspace(module: LearnerWorkspaceModule) {
  return useQuery<ApiLearnerWorkspaceResponse>({
    queryKey: learnerWorkspaceKey(module),
    queryFn: () => lwFetch<ApiLearnerWorkspaceResponse>(`${BASE}${module}/`),
  });
}

export function postLearnerAction(actionPath: string, payload: Record<string, unknown>): Promise<Record<string, unknown>> {
  return lwFetch<Record<string, unknown>>(actionPath, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

/** Recursively turns "/api/v1/site/assets/..." strings into `{ uri: `${apiUrl}${path}` }` for `<Image />`. */
export function resolveLearnerAssets<T>(value: T, apiUrl: string): T {
  const base = apiUrl.replace(/\/+$/, '');
  const walk = (node: unknown): unknown => {
    if (typeof node === 'string') {
      if (node.startsWith('/api/v1/site/assets/')) {
        return { uri: `${base}${node}` };
      }
      return node;
    }
    if (Array.isArray(node)) return node.map(walk);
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
