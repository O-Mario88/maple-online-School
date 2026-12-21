import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { API_URL, session } from '@/lib/api/client';

async function apiJson<T>(path: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
  };
  const res = await session.fetch(new Request(`${API_URL}${path}`, { ...init, headers }));
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const err = (await res.json()) as { detail?: string; message?: string };
      if (err?.detail) msg = err.detail;
      else if (err?.message) msg = err.message;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

export interface ApiTeacherShortClip {
  id: string;
  title: string;
  subject: string;
  source: string;
  moment: string;
  status: string;
}

export function useTeacherShorts() {
  return useQuery<{ clips: ApiTeacherShortClip[] }>({
    queryKey: ['teacher', 'shorts'],
    queryFn: () => apiJson<{ clips: ApiTeacherShortClip[] }>('/api/v1/teacher/shorts/'),
  });
}

export function usePublishTeacherShort() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      clip_ref: string;
      title: string;
      subject_label: string;
      source_label: string;
      moment_label: string;
    }) =>
      apiJson<{ id: number; clip_ref: string; status: string }>('/api/v1/teacher/shorts/', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['teacher', 'shorts'] });
    },
  });
}
