/** The host console's calls on the Go API: the session to open, its console, and ending it. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Linking, Share } from 'react-native';

import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import { NO_ROOM_LINK } from '@/lib/lessons/room';
import { toast } from '@/lib/toast';

type Console = components['schemas']['LiveHostConsole'];
type Session = components['schemas']['LiveSession'];

const NOT_FOUND = 404;
const FORBIDDEN = 403;
const ROSTER_REFRESH_MS = 30_000;

/** The teacher's scheduled sessions, then all of them, for choosing the one to open. */
export function useHostSessions(enabled: boolean) {
  return useQuery({
    queryKey: ['live-sessions', 'host-choice'],
    enabled,
    queryFn: async (): Promise<Session[]> => {
      const scheduled = await api.GET('/api/v1/live-sessions/live-session/', { params: { query: { status: 'scheduled' } } });
      if (scheduled.error || !scheduled.data) throw new Error('Could not load your live sessions.');
      const all = await api.GET('/api/v1/live-sessions/live-session/');
      if (all.error || !all.data) throw new Error('Could not load your live sessions.');
      const seen = new Set(scheduled.data.results.map((s) => s.id));
      return [...scheduled.data.results, ...all.data.results.filter((s) => !seen.has(s.id))];
    },
  });
}

/** The console of one session; null when the person doesn't run it or it doesn't exist. */
export function useHostConsole(id: number | null) {
  return useQuery({
    queryKey: ['live-sessions', id, 'host'],
    enabled: id !== null,
    // Learners come in while the class runs.
    refetchInterval: ROSTER_REFRESH_MS,
    queryFn: async (): Promise<Console | null> => {
      const { data, error, response } = await api.GET('/api/v1/live-sessions/live-session/{id}/host/', { params: { path: { id: id as number } } });
      if (response.status === NOT_FOUND || response.status === FORBIDDEN) return null;
      if (error || !data) throw new Error('Could not load the host console.');
      return data;
    },
  });
}

/** Ends the class and closes its room; true when it saved. Its recording, not its teacher, completes the lesson. */
export function useEndClass(id: number | null) {
  const client = useQueryClient();
  const end = useMutation({
    mutationFn: async () => {
      const { error } = await api.POST('/api/v1/live-sessions/live-session/{id}/end/', { params: { path: { id: id as number } } });
      if (error) throw new Error((error as { detail?: string }).detail ?? 'Could not end the class.');
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ['live-sessions'] }),
  });
  return async (): Promise<boolean> => {
    try {
      await end.mutateAsync();
      toast('Class ended. The lesson completes when its recording of 30 minutes or more is posted.');
      return true;
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not end the class.');
      return false;
    }
  };
}

/** Opens a link, saying so when the device can't. */
export async function openLink(href: string | null | undefined): Promise<void> {
  if (!href) {
    toast(NO_ROOM_LINK);
    return;
  }
  try {
    await Linking.openURL(href);
  } catch {
    toast('Could not open this link on this device.');
  }
}

/** Copies the room link on the web, or offers it to share on a phone. */
export async function shareLink(href: string | null | undefined): Promise<void> {
  if (!href) {
    toast(NO_ROOM_LINK);
    return;
  }
  if (typeof navigator !== 'undefined' && navigator.clipboard) {
    try {
      await navigator.clipboard.writeText(href);
      toast('Join link copied. Share it with learners or a co-teacher.');
      return;
    } catch {
      // Falls through to the share sheet.
    }
  }
  await Share.share({ message: href });
}
