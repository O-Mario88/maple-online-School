/**
 * A real build's Q&A review: the teacher's question, class progress, key-concept counts and answers from
 * GET /network/posts/{id}/review/, and every control's change sent to the API (feedback, Helpful, the
 * unsent draft, Remind, editing and closing the question), each refreshing the review after.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import type { QaOps, QuestionChange } from '@/features/network/qa/use-qa-review';
import { api, API_URL } from '@/lib/api/client';
import { toast } from '@/lib/toast';

import { toAttachments } from './feedback-files';
import { uploadFeedbackMedia } from './feedback-media';

import { type ApiQuestionReview, type QuestionReview, reviewFromApi } from './review';

export interface LiveReview {
  pending: boolean;
  error: Error | null;
  review: QuestionReview | null;
  ops: QaOps;
}

const NOT_YOURS = 'Only the teacher who asked sees every answer.';
const TOO_SOON = 'You reminded them less than an hour ago.';

const key = (id: number | null) => ['network', 'review', id] as const;

async function said(run: () => Promise<{ error?: unknown; response: Response }>, fallback: string): Promise<boolean> {
  try {
    const { error, response } = await run();
    if (!error) return true;
    const detail = (error as { detail?: string }).detail;
    toast(response.status === 429 ? TOO_SOON : (detail ?? fallback));
  } catch {
    toast(fallback);
  }
  return false;
}

export function useLiveReview(id: number | null): LiveReview {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: key(id),
    enabled: id != null,
    queryFn: async (): Promise<ApiQuestionReview> => {
      const { data, error, response } = await api.GET('/api/v1/network/posts/{id}/review/', { params: { path: { id: id as number } } });
      if (response.status === 403) throw new Error(NOT_YOURS);
      if (error || !data) throw new Error((error as { detail?: string } | undefined)?.detail ?? 'Could not load that question.');
      return data;
    },
  });
  const review = useMemo(() => (query.data ? reviewFromApi(query.data, API_URL) : null), [query.data]);
  const refresh = () => void client.invalidateQueries({ queryKey: ['network'] });
  const post = id as number;
  const answer = (a: string) => ({ path: { id: Number(a) } });

  const ops: QaOps = {
    feedback: async (a, feedback, helpful, files) => {
      const body = { feedback, helpful, attachments: toAttachments(files) };
      const ok = await said(() => api.POST('/api/v1/network/answers/{id}/feedback/', { params: { ...answer(a), header: { 'Idempotency-Key': `${a}-${Date.now()}` } }, body }), 'Could not send your feedback.');
      if (ok) refresh();
      return ok;
    },
    helpful: async (a, on) => {
      const ok = await said(() => api.PUT('/api/v1/network/answers/{id}/helpful/', { params: answer(a), body: { helpful: on } }), 'Could not change the Helpful mark.');
      if (ok) refresh();
      return ok;
    },
    upload: async (kind, file) => {
      const out = await uploadFeedbackMedia(kind, file);
      if ('id' in out) return out.id;
      toast(out.detail);
      return null;
    },
    draft: async (a, draft) => {
      await said(() => api.PUT('/api/v1/network/answers/{id}/draft/', { params: answer(a), body: { draft } }), 'Could not keep your draft.');
    },
    remind: async () => {
      try {
        const { data, error, response } = await api.POST('/api/v1/network/posts/{id}/remind/', { params: { path: { id: post } } });
        if (error || !data) {
          toast(response.status === 429 ? TOO_SOON : ((error as { detail?: string } | undefined)?.detail ?? 'Could not send the reminders.'));
          return null;
        }
        refresh();
        return data.reminded;
      } catch {
        toast('Could not send the reminders.');
        return null;
      }
    },
    edit: async (c: QuestionChange) => {
      const body = {
        ...(c.title != null ? { title: c.title } : {}),
        ...(c.prompt != null ? { body: c.prompt } : {}),
        ...(c.concepts != null ? { key_concepts: [...c.concepts] } : {}),
        ...(c.open != null ? { status: c.open ? ('open' as const) : ('closed' as const) } : {}),
      };
      const ok = await said(() => api.PATCH('/api/v1/network/posts/{id}/question/', { params: { path: { id: post } }, body }), 'Could not save the question.');
      if (ok) refresh();
      return ok;
    },
  };

  return {
    // A bad link loads nothing, so it isn't pending (the page says it wasn't found).
    pending: id != null && query.isPending,
    error: query.error,
    review,
    ops,
  };
}
