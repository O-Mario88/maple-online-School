/** The recordings a teacher has on Maple, and the two ways one comes to a class: chosen from them, or uploaded. */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { api, API_URL, session } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import { sendFilm } from '@/lib/files/send-film';
import type { LocalFile } from '@/lib/network/feedback-media';

import { KEY } from './attendance-api';

export type SavedRecording = components['schemas']['SavedRecording'];

const LARGEST = 4 * 1024 ** 3;
const FAILED = 'Could not add the recording. Please try again.';
const REFUSED_FROM = 400;

export function useSavedRecordings(lesson: number, open: boolean) {
  return useQuery({
    queryKey: [...KEY, 'saved-recordings', lesson],
    enabled: open,
    queryFn: async () => {
      const { data } = await api.GET('/api/v1/lessons/lesson-recording/saved/', { params: { query: { lesson } } });
      if (!data) throw new Error('Could not load your saved recordings.');
      return data;
    },
  });
}

/** What the server said about a film, in its own words where it has any. */
function reasonIn(body: string): string {
  try {
    const { detail } = JSON.parse(body) as { detail?: unknown };
    return typeof detail === 'string' && detail ? detail : FAILED;
  } catch {
    return FAILED;
  }
}

export interface RecordingActions {
  /** Puts a saved recording with the class. */
  choose: (recording: number) => Promise<void>;
  /** Sends a video of the class, which joins the saved recordings. */
  upload: (film: LocalFile, watch: { onProgress: (share: number) => void; signal: AbortSignal }) => Promise<void>;
}

/** Each throws an Error whose message can be shown. */
export function useRecordingActions(lesson: number): RecordingActions {
  const client = useQueryClient();
  return useMemo(() => {
    const changed = () => client.invalidateQueries({ queryKey: KEY });
    return {
      choose: async (recording) => {
        const { error } = await api.POST('/api/v1/lessons/lesson-recording/', { body: { lesson, recording } });
        if (error) throw new Error((error as { detail?: string }).detail ?? FAILED);
        await changed();
      },
      upload: async (film, watch) => {
        if ((film.size ?? 0) > LARGEST) throw new Error('This video is larger than 4 GB. Save it at a lower quality, such as 720p, and try again.');
        const { status, body } = await sendFilm(`${API_URL.replace(/\/+$/, '')}/api/v1/lessons/lesson-recording/upload/?lesson=${lesson}`, await session.token(), film, watch);
        if (status >= REFUSED_FROM) throw new Error(reasonIn(body));
        await changed();
      },
    };
  }, [client, lesson]);
}
