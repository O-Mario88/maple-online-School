/**
 * Maple Command's inbox, for its admins: the conversations and figures for a range
 * (GET /api/v1/command/communications/messages/), and a conversation started, written in, reacted to, read, archived,
 * muted for the signed-in admin, or given a task or a meeting. A refusal is said in the API's own words.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { api } from '@/lib/api/client';
import { toast } from '@/lib/toast';

const KEY = ['command', 'communications', 'messages'] as const;
export const LOAD_FAILED = 'Could not load the messages.';
const SEND_FAILED = 'That didn’t go through. Please try again.';
const THREAD = '/api/v1/command/communications/threads/';

type Days = { from: string; to: string } | null;

const problem = (error: unknown) => (error as { detail?: string } | undefined)?.detail ?? SEND_FAILED;

/** The inbox for a range of days, or for its latest month while none is chosen. */
export function useMessagesPage(days: Days) {
  return useQuery({
    queryKey: [...KEY, days?.from ?? '', days?.to ?? ''],
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/command/communications/messages/', { params: { query: days ?? {} } });
      if (error || !data) throw new Error(LOAD_FAILED);
      return data;
    },
  });
}

export function useMessageActions() {
  const client = useQueryClient();
  return useMemo(() => {
    /** The API's answer once the inbox has reloaded; null when refused, which is said. */
    const done = async <T>(sent: Promise<{ data?: T; error?: unknown }>): Promise<T | null> => {
      const { data, error } = await sent;
      if (error || data === undefined) {
        toast(problem(error));
        return null;
      }
      await client.invalidateQueries({ queryKey: KEY });
      return data;
    };
    const on = (ref: string) => ({ params: { path: { ref } } });
    return {
      start: (text: string) => done(api.POST(THREAD, { body: { text } })),
      write: (ref: string, body: string) => done(api.POST(`${THREAD}{ref}/messages/`, { ...on(ref), body: { body } })),
      react: (ref: string, message: number, emoji: string) => done(api.POST(`${THREAD}{ref}/reactions/`, { ...on(ref), body: { message, emoji } })),
      read: (ref: string) => done(api.POST(`${THREAD}{ref}/read/`, on(ref))),
      archive: (ref: string, archived: boolean) => done(api.POST(`${THREAD}{ref}/archive/`, { ...on(ref), body: { archived } })),
      mute: (ref: string, muted: boolean) => done(api.POST(`${THREAD}{ref}/mute/`, { ...on(ref), body: { muted } })),
      task: (ref: string, body: string) => done(api.POST(`${THREAD}{ref}/tasks/`, { ...on(ref), body: { body } })),
      meet: (ref: string) => done(api.POST(`${THREAD}{ref}/meetings/`, on(ref))),
    };
  }, [client]);
}
