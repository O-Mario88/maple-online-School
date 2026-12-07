/** Guidance and counselling from the API (docs/curriculum-ncdc.md section 14, N8c). */
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { useSubmit } from '@/lib/api/use-submit';

import type { CounselGuide, CounselMine, CounselSessionChange, CounselSessionInput, CounselSummary } from './counselling';

const guideKey = ['counselling', 'guide'] as const;
const mineKey = ['counselling', 'mine'] as const;
const summaryKey = (school: number) => ['counselling', 'summary', school] as const;

const detailOf = (error: unknown, fallback: string) => (error as { detail?: string } | undefined)?.detail ?? fallback;

/** The staff guide. Learners and parents never ask for it. */
export function useCounselGuide(enabled: boolean) {
  return useQuery({
    queryKey: guideKey,
    enabled,
    staleTime: Infinity,
    queryFn: async (): Promise<CounselGuide> => {
      const { data, error } = await api.GET('/api/v1/counselling/guide/');
      if (error || !data) throw new Error(detailOf(error, 'Could not load the counselling guide.'));
      return data;
    },
  });
}

/** The schools where the user counsels and their own sessions, which no one else can read. */
export function useCounselMine(enabled: boolean) {
  return useQuery({
    queryKey: mineKey,
    enabled,
    queryFn: async (): Promise<CounselMine> => {
      const { data, error } = await api.GET('/api/v1/counselling/');
      if (error || !data) throw new Error(detailOf(error, 'Could not load your counselling record.'));
      return data;
    },
  });
}

/** Records a session, then shows the record the server returns. */
export function useRecordSession() {
  const client = useQueryClient();
  return useSubmit(
    async (body: CounselSessionInput): Promise<CounselMine> => {
      const { data, error } = await api.POST('/api/v1/counselling/', { body });
      if (error || !data) throw new Error(detailOf(error, 'Could not record the session. Please try again.'));
      return data;
    },
    (data) => client.setQueryData(mineKey, data),
  );
}

/** Changes the plan, referral or follow-up of one of the user's sessions, or closes it. */
export function useChangeSession() {
  const client = useQueryClient();
  return useSubmit(
    async ({ id, body }: { id: number; body: CounselSessionChange }): Promise<CounselMine> => {
      const { data, error } = await api.PUT('/api/v1/counselling/{session}/', { params: { path: { session: id } }, body });
      if (error || !data) throw new Error(detailOf(error, 'Could not save the change. Please try again.'));
      return data;
    },
    (data) => client.setQueryData(mineKey, data),
  );
}

/** A school's counts and due follow-ups. Only its headteacher, deputy and director of studies ask. */
export function useCounselSummary(school: number, enabled: boolean) {
  return useQuery({
    queryKey: summaryKey(school),
    enabled,
    queryFn: async (): Promise<CounselSummary> => {
      const { data, error } = await api.GET('/api/v1/schools/{school}/counselling/', { params: { path: { school } } });
      if (error || !data) throw new Error(detailOf(error, "Could not load the school's counselling summary."));
      return data;
    },
  });
}

/** Names a teacher to counsel, or takes a named teacher off; the summary follows. */
export function useCounsellors(school: number) {
  const client = useQueryClient();
  return useSubmit(
    async ({ user, name }: { user: number; name: boolean }): Promise<CounselSummary> => {
      const { data, error } = name
        ? await api.POST('/api/v1/schools/{school}/counselling/counsellors/', { params: { path: { school } }, body: { user_id: user } })
        : await api.DELETE('/api/v1/schools/{school}/counselling/counsellors/{user}/', { params: { path: { school, user } } });
      if (error || !data) throw new Error(detailOf(error, 'Could not change who counsels. Please try again.'));
      return data;
    },
    (data) => client.setQueryData(summaryKey(school), data),
  );
}
