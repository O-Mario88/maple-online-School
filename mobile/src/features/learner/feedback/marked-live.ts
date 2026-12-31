/** A learner's marked assignment on the Go API. */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { downloadPath } from '@/features/learner/exams/apply/documentFiles';
import { learnerAssetSource } from '@/features/learner/records-api';
import { api } from '@/lib/api/client';

import type { MarkedActions, MarkedPageData } from './marked';

const markedKey = (ref: string) => ['learner', 'marked-assignment', ref] as const;
const NOT_MARKED = 'not_marked';

/** Why the page couldn't be shown; waiting is true while the teacher hasn't marked the work. */
export class MarkedError extends Error {
  readonly waiting: boolean;
  constructor(error: unknown, otherwise: string) {
    const { code, detail } = (error ?? {}) as { code?: string; detail?: string };
    super(detail ?? otherwise);
    this.waiting = code === NOT_MARKED;
  }
}

const drawn = (path: string) => (path ? learnerAssetSource(path) : null);

export function useMarkedWork(ref: string) {
  return useQuery({
    queryKey: markedKey(ref),
    retry: (count, error) => !(error instanceof MarkedError && error.waiting) && count < 2,
    queryFn: async (): Promise<MarkedPageData> => {
      const { data, error } = await api.GET('/api/v1/learner/assignments/{ref}/feedback/', { params: { path: { ref } } });
      if (!data) throw new MarkedError(error, 'Could not open your feedback.');
      return {
        ...data,
        teacher: { ...data.teacher, photo: drawn(data.teacher.photo) },
        pages: data.pages.map((p) => ({ ...p, image: drawn(p.image) })),
        video: data.video && { ...data.video, frame: drawn(data.video.frame) },
      };
    },
  });
}

export function useMarkedActions(ref: string, work: MarkedPageData | undefined): MarkedActions {
  const client = useQueryClient();
  const file = work?.pdf_path ?? '';
  const title = work?.title ?? '';
  return useMemo(() => {
    const refresh = () => client.invalidateQueries({ queryKey: markedKey(ref) });
    return {
      practise: async (picks) => {
        const { data, error } = await api.POST('/api/v1/learner/assignments/{ref}/practice/', { params: { path: { ref } }, body: { picks } });
        if (!data) throw new MarkedError(error, 'Could not save your practice. Please try again.');
        await refresh();
        return data;
      },
      message: async (body) => {
        const { data, error } = await api.POST('/api/v1/learner/assignments/{ref}/feedback/messages/', { params: { path: { ref } }, body: { body } });
        if (!data) throw new MarkedError(error, 'Could not send. Please try again.');
        await refresh();
        return data.thread_id;
      },
      reflect: async (reflection) => {
        const { data, error } = await api.PUT('/api/v1/learner/assignments/{ref}/reflection/', { params: { path: { ref } }, body: { reflection } });
        if (!data) throw new MarkedError(error, 'Could not save your reflection. Please try again.');
        await refresh();
      },
      download: () => downloadPath(file, `${title || 'Marked work'}.pdf`),
    };
  }, [client, ref, file, title]);
}
