import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { API_URL, session } from '@/lib/api/client';
import { type LocalFile, uploadFeedbackMedia } from '@/lib/network/feedback-media';

import type { ApiParentChatMessage, ApiParentMeeting, ApiParentMessagesResponse } from './messages-data';

const BASE = '/api/v1/family/messages/';
export const PARENT_MESSAGES_KEY = ['family', 'messages'] as const;

async function msgFetch<T>(path: string, init?: RequestInit): Promise<T> {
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

export function useParentMessages() {
  return useQuery<ApiParentMessagesResponse>({
    queryKey: PARENT_MESSAGES_KEY,
    queryFn: () => msgFetch<ApiParentMessagesResponse>(BASE),
  });
}

export function useSendParentMessage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ threadId, text, file }: { threadId: string; text: string; file?: LocalFile }) => {
      const up = file ? await uploadFeedbackMedia('document', file) : null;
      if (up && 'detail' in up) throw new Error(up.detail);
      return msgFetch<ApiParentChatMessage>(`${BASE}threads/${encodeURIComponent(threadId)}/messages/`, {
        method: 'POST',
        body: JSON.stringify({ text, ...(up && file ? { media: up.id, file_name: file.name } : {}) }),
      });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: PARENT_MESSAGES_KEY });
    },
  });
}

export function useMarkParentThreadRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (threadId: string) =>
      msgFetch<{ read: boolean }>(`${BASE}threads/${encodeURIComponent(threadId)}/read/`, {
        method: 'POST',
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: PARENT_MESSAGES_KEY });
    },
  });
}

export function useBookParentMeeting() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { teacher: string; subject?: string; child?: string; meeting_type: string; mode: string; when: string }) =>
      msgFetch<ApiParentMeeting>(`${BASE}meetings/`, {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: PARENT_MESSAGES_KEY });
    },
  });
}

export function useUpdateParentMeeting() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: number; patch: { when?: string; mode?: string; status?: string } }) =>
      msgFetch<ApiParentMeeting>(`${BASE}meetings/${id}/`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: PARENT_MESSAGES_KEY });
    },
  });
}

export function useDeleteParentMeeting() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) =>
      msgFetch<void>(`${BASE}meetings/${id}/`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: PARENT_MESSAGES_KEY });
    },
  });
}
