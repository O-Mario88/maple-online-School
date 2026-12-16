import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api, API_URL, session } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import { useSubmit } from '@/lib/api/use-submit';

import { isThread } from './view';

export type MessageCategory = 'academic' | 'admissions' | 'events' | 'announcements';

export type ThreadSummary = components['schemas']['ThreadSummary'] & {
  category?: MessageCategory;
  class_name?: string;
  starred?: boolean;
  archived?: boolean;
  unread?: boolean;
  last_read_at?: string;
  message_count?: number;
};

export type Thread = components['schemas']['Thread'] & {
  category?: MessageCategory;
  class_name?: string;
  starred?: boolean;
  archived?: boolean;
  last_read_at?: string;
};

export interface Contact {
  id: number;
  name: string;
  role: string;
}

export interface Recipient {
  id: number;
  name: string;
  class_name?: string;
  parent_name?: string;
}

export interface ThreadState {
  thread_id: number;
  starred: boolean;
  archived: boolean;
  last_read_at?: string;
}

function fail(error: unknown, fallback: string): never {
  throw new Error((error as { detail?: string } | undefined)?.detail ?? fallback);
}

async function parseJson<T>(res: Response, fallback: string): Promise<T> {
  const data = (await res.json().catch(() => null)) as (T & { detail?: string }) | null;
  if (!res.ok || !data) throw new Error(data?.detail ?? fallback);
  return data;
}

export function useThreads() {
  return useQuery({
    queryKey: ['messages', 'threads'],
    queryFn: async (): Promise<ThreadSummary[]> => {
      const { data, error } = await api.GET('/api/v1/messages/threads/');
      if (error || !data) fail(error, 'Could not load your messages.');
      return data.results as ThreadSummary[];
    },
  });
}

export function useThread(id: number) {
  return useQuery({
    queryKey: ['messages', 'thread', id],
    refetchInterval: 30 * 1000,
    queryFn: async (): Promise<Thread> => {
      const { data, error } = await api.GET('/api/v1/messages/threads/{id}/', { params: { path: { id } } });
      if (error || !data) fail(error, 'Could not open this conversation.');
      return data as Thread;
    },
  });
}

export function useContacts(student: number | null) {
  return useQuery({
    queryKey: ['messages', 'contacts', student],
    enabled: student != null,
    queryFn: async (): Promise<Contact[]> => {
      const { data, error } = await api.GET('/api/v1/messages/contacts/', { params: { query: { student: student as number } } });
      if (error || !data) fail(error, 'Could not load who you can write to.');
      return data.results;
    },
  });
}

export function useRecipients(enabled = true) {
  return useQuery({
    queryKey: ['messages', 'recipients'],
    enabled,
    queryFn: async (): Promise<Recipient[]> => {
      const res = await session.fetch(new Request(`${API_URL}/api/v1/messages/recipients/`));
      const payload = await parseJson<{ results?: Recipient[] }>(res, 'Could not load learners you can message.');
      return payload.results ?? [];
    },
  });
}

export function useStartThread() {
  const client = useQueryClient();
  return useSubmit(
    async (
      body: { student: number; staff?: number; subject: string; category?: MessageCategory; body: string },
      key,
    ): Promise<Thread> => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/messages/threads/`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
          body: JSON.stringify(body),
        }),
      );
      const data = await parseJson<Thread>(res, 'Could not send.');
      if (!isThread(data)) fail(undefined, 'Sent, but the conversation could not be opened. Find it in Messages.');
      return data;
    },
    () => client.invalidateQueries({ queryKey: ['messages'] }),
  );
}

export function useReply(id: number) {
  const client = useQueryClient();
  return useSubmit(
    async (body: string, key): Promise<Thread> => {
      const { data, error } = await api.POST('/api/v1/messages/threads/{id}/messages/', {
        params: { path: { id }, header: { 'Idempotency-Key': key } },
        body: { body },
      });
      if (error || !data) fail(error, 'Could not send.');
      return data as Thread;
    },
    (thread) => {
      if (isThread(thread)) client.setQueryData(['messages', 'thread', id], thread);
      else void client.invalidateQueries({ queryKey: ['messages', 'thread', id] });
      return client.invalidateQueries({ queryKey: ['messages', 'threads'] });
    },
  );
}

export function useUpdateThreadState() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({
      threadId,
      starred,
      archived,
      markRead,
    }: {
      threadId: number;
      starred?: boolean;
      archived?: boolean;
      markRead?: boolean;
    }): Promise<ThreadState> => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/messages/threads/${threadId}/state/`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...(starred !== undefined ? { starred } : {}),
            ...(archived !== undefined ? { archived } : {}),
            ...(markRead ? { mark_read: true } : {}),
          }),
        }),
      );
      return parseJson<ThreadState>(res, 'Could not update conversation.');
    },
    onSuccess: (st) => {
      client.setQueryData<ThreadSummary[]>(['messages', 'threads'], (prev) =>
        prev?.map((t) =>
          t.id === st.thread_id
            ? {
                ...t,
                starred: st.starred,
                archived: st.archived,
                last_read_at: st.last_read_at ?? t.last_read_at,
                unread: st.last_read_at ? false : t.unread,
              }
            : t,
        ),
      );
      client.setQueryData<Thread>(['messages', 'thread', st.thread_id], (prev) =>
        prev
          ? {
              ...prev,
              starred: st.starred,
              archived: st.archived,
              last_read_at: st.last_read_at ?? prev.last_read_at,
            }
          : prev,
      );
    },
  });
}
