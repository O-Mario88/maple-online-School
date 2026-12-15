import { useQuery } from '@tanstack/react-query';

import type { Picture } from '@/components/picture';
import type { TeacherMe } from '@/features/teacher/frame/TeacherFrame';
import { API_URL, session } from '@/lib/api/client';

export type TeacherWorkspaceModule =
  | 'attendance'
  | 'course_editor'
  | 'host'
  | 'library'
  | 'studio'
  | 'verification'
  | 'shorts';

export interface ApiTeacherWorkspaceMe {
  name: string;
  avatar: string;
  notifications: number;
  mode: string;
}

export interface ApiTeacherWorkspaceResponse {
  teacher_id: number;
  module: TeacherWorkspaceModule;
  me: ApiTeacherWorkspaceMe;
  section: Record<string, unknown>;
  live_records: Record<string, unknown>[];
}

const BASE = '/api/v1/teacher/workspace/';

export const teacherWorkspaceKey = (module: TeacherWorkspaceModule) => ['teacher', 'workspace', module] as const;

async function twFetch<T>(path: string, init?: RequestInit): Promise<T> {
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

export function useTeacherWorkspace(module: TeacherWorkspaceModule) {
  return useQuery<ApiTeacherWorkspaceResponse>({
    queryKey: teacherWorkspaceKey(module),
    queryFn: () => twFetch<ApiTeacherWorkspaceResponse>(`${BASE}${module}/`),
  });
}

export function putTeacherWorkspaceSection(module: TeacherWorkspaceModule, section: Record<string, unknown>): Promise<ApiTeacherWorkspaceResponse> {
  return twFetch<ApiTeacherWorkspaceResponse>(`${BASE}${module}/`, {
    method: 'PUT',
    body: JSON.stringify({ section }),
  });
}

export function postTeacherAction(actionPath: string, payload: Record<string, unknown>): Promise<Record<string, unknown>> {
  return twFetch<Record<string, unknown>>(actionPath, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

/** Recursively turns "/api/v1/site/assets/..." strings into `{ uri: `${apiUrl}${path}` }` for `<Image />`. */
export function resolveTeacherAssets<T>(value: T, apiUrl: string): T {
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

export function adaptTeacherMe(me: ApiTeacherWorkspaceMe, apiUrl: string): TeacherMe {
  const avatar = resolveTeacherAssets(me.avatar || '/api/v1/site/assets/teacher/teacher-home-sarah.png', apiUrl) as Picture;
  return {
    name: me.name || 'Teacher',
    avatar,
    notifications: me.notifications ?? 0,
    mode: me.mode || 'Teacher Mode',
  };
}
