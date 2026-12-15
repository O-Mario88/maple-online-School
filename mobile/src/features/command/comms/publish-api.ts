/**
 * React Query hooks for Maple Command › Communications › Announcements & Broadcasts
 * (`/api/v1/command/comms/announcements/` and `/api/v1/command/comms/broadcasts/`).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import type { Audience } from '@/features/command/views/CommsAnnouncements';
import type { Channel } from '@/features/command/views/CommsBroadcasts';
import { API_URL, session } from '@/lib/api/client';

import type { ApiAnnouncement, ApiAnnouncementsPage, ApiBroadcast, ApiBroadcastsPage } from './publish-data';

export const ANNOUNCEMENTS_KEY = ['command', 'comms', 'announcements'] as const;
export const BROADCASTS_KEY = ['command', 'comms', 'broadcasts'] as const;

async function parseJson<T>(res: Response, fallback: string): Promise<T> {
  const body = (await res.json().catch(() => null)) as (T & { detail?: string }) | null;
  if (!res.ok || !body) throw new Error(body?.detail ?? fallback);
  return body;
}

export function useMapleAnnouncements() {
  return useQuery({
    queryKey: ANNOUNCEMENTS_KEY,
    queryFn: async (): Promise<ApiAnnouncementsPage> => {
      const res = await session.fetch(new Request(`${API_URL}/api/v1/command/comms/announcements/`));
      return parseJson<ApiAnnouncementsPage>(res, 'Could not load announcements.');
    },
    staleTime: 30_000,
  });
}

export function useAnnouncementActions() {
  const client = useQueryClient();
  const base = `${API_URL}/api/v1/command/comms/announcements/`;

  const call = async (url: string, method: string, body?: unknown, fallback = 'Action failed.') => {
    const res = await session.fetch(
      new Request(url, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      }),
    );
    return parseJson<{ announcement: ApiAnnouncement; page: ApiAnnouncementsPage }>(res, fallback);
  };

  const createMut = useMutation({
    mutationFn: (title: string) => call(base, 'POST', { title }, 'Could not create announcement.'),
    onSuccess: (out) => client.setQueryData(ANNOUNCEMENTS_KEY, out.page),
  });
  const editMut = useMutation({
    mutationFn: (v: { id: string; title: string }) => call(`${base}${encodeURIComponent(v.id)}/`, 'PATCH', { title: v.title }, 'Could not update announcement.'),
    onSuccess: (out) => client.setQueryData(ANNOUNCEMENTS_KEY, out.page),
  });
  const publishMut = useMutation({
    mutationFn: (id: string) => call(`${base}${encodeURIComponent(id)}/publish/`, 'POST', undefined, 'Could not publish announcement.'),
    onSuccess: (out) => client.setQueryData(ANNOUNCEMENTS_KEY, out.page),
  });
  const scheduleMut = useMutation({
    mutationFn: (v: { id: string; dateLabel: string }) => call(`${base}${encodeURIComponent(v.id)}/schedule/`, 'POST', { date_label: v.dateLabel }, 'Could not schedule announcement.'),
    onSuccess: (out) => client.setQueryData(ANNOUNCEMENTS_KEY, out.page),
  });
  const archiveMut = useMutation({
    mutationFn: (id: string) => call(`${base}${encodeURIComponent(id)}/archive/`, 'POST', undefined, 'Could not archive announcement.'),
    onSuccess: (out) => client.setQueryData(ANNOUNCEMENTS_KEY, out.page),
  });
  const dupMut = useMutation({
    mutationFn: (id: string) => call(`${base}${encodeURIComponent(id)}/duplicate/`, 'POST', undefined, 'Could not duplicate announcement.'),
    onSuccess: (out) => client.setQueryData(ANNOUNCEMENTS_KEY, out.page),
  });

  return useMemo(
    () => ({
      create: async (title: string): Promise<{ id?: string; error?: string }> => {
        try {
          const out = await createMut.mutateAsync(title);
          return { id: out.announcement.id };
        } catch (err) {
          return { error: err instanceof Error ? err.message : 'Could not create announcement.' };
        }
      },
      edit: async (id: string, title: string): Promise<string | undefined> => {
        try {
          await editMut.mutateAsync({ id, title });
          return undefined;
        } catch (err) {
          return err instanceof Error ? err.message : 'Could not update announcement.';
        }
      },
      publish: async (id: string): Promise<string | undefined> => {
        try {
          await publishMut.mutateAsync(id);
          return undefined;
        } catch (err) {
          return err instanceof Error ? err.message : 'Could not publish announcement.';
        }
      },
      schedule: async (id: string, dateLabel: string): Promise<string | undefined> => {
        try {
          await scheduleMut.mutateAsync({ id, dateLabel });
          return undefined;
        } catch (err) {
          return err instanceof Error ? err.message : 'Could not schedule announcement.';
        }
      },
      archive: async (id: string): Promise<string | undefined> => {
        try {
          await archiveMut.mutateAsync(id);
          return undefined;
        } catch (err) {
          return err instanceof Error ? err.message : 'Could not archive announcement.';
        }
      },
      duplicate: async (id: string): Promise<{ id?: string; error?: string }> => {
        try {
          const out = await dupMut.mutateAsync(id);
          return { id: out.announcement.id };
        } catch (err) {
          return { error: err instanceof Error ? err.message : 'Could not duplicate announcement.' };
        }
      },
    }),
    [createMut, editMut, publishMut, scheduleMut, archiveMut, dupMut],
  );
}

export function useMapleBroadcasts() {
  return useQuery({
    queryKey: BROADCASTS_KEY,
    queryFn: async (): Promise<ApiBroadcastsPage> => {
      const res = await session.fetch(new Request(`${API_URL}/api/v1/command/comms/broadcasts/`));
      return parseJson<ApiBroadcastsPage>(res, 'Could not load broadcasts.');
    },
    staleTime: 30_000,
  });
}

export interface SendBroadcastInput {
  title: string;
  content: string;
  audience: Audience;
  channels: readonly Channel[];
  when: 'now' | 'later';
  whenLabel?: string;
  reach: number;
}

export function useBroadcastActions() {
  const client = useQueryClient();

  const sendMut = useMutation({
    mutationFn: async (v: SendBroadcastInput) => {
      const res = await session.fetch(
        new Request(`${API_URL}/api/v1/command/comms/broadcasts/`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: v.title,
            content: v.content,
            audience: v.audience,
            channels: v.channels,
            when: v.when,
            when_label: v.whenLabel,
            reach: v.reach,
          }),
        }),
      );
      return parseJson<{ broadcast: ApiBroadcast; page: ApiBroadcastsPage }>(res, 'Could not send broadcast.');
    },
    onSuccess: (out) => client.setQueryData(BROADCASTS_KEY, out.page),
  });

  return useMemo(
    () => ({
      send: async (v: SendBroadcastInput): Promise<{ id?: string; error?: string }> => {
        try {
          const out = await sendMut.mutateAsync(v);
          return { id: out.broadcast.id };
        } catch (err) {
          return { error: err instanceof Error ? err.message : 'Could not send broadcast.' };
        }
      },
    }),
    [sendMut],
  );
}
