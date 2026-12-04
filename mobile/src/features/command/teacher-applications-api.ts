/**
 * Teacher applications for Maple administrators: the list by status (GET /api/v1/teacher-applications/),
 * one application (GET …/{user}/), and the decision (POST …/{user}/approve/ or …/decline/ with a reason).
 * A decision refreshes the list and the application.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { useSubmit } from '@/lib/api/use-submit';

export type QueueStatus = 'submitted' | 'approved' | 'declined';

const KEY = ['command', 'teacher-applications'] as const;
const detailOf = (error: unknown, fallback: string) => (error as { detail?: string } | undefined)?.detail ?? fallback;

export function useApplicationQueue(status: QueueStatus) {
  return useQuery({
    queryKey: [...KEY, 'list', status],
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/teacher-applications/', { params: { query: { status } } });
      if (error || !data) throw new Error('Could not load the teacher applications.');
      return data.results;
    },
  });
}

export function useApplicationDetail(user: number | null) {
  return useQuery({
    enabled: user !== null,
    queryKey: [...KEY, 'one', user],
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/teacher-applications/{user}/', { params: { path: { user: user ?? 0 } } });
      if (error || !data) throw new Error('Could not load that application.');
      return data;
    },
  });
}

function useRefresh() {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: KEY });
}

export function useApproveApplication() {
  const refresh = useRefresh();
  return useSubmit(async (user: number) => {
    const { data, error } = await api.POST('/api/v1/teacher-applications/{user}/approve/', { params: { path: { user } } });
    if (error || !data) throw new Error(detailOf(error, 'Could not approve that application. Please try again.'));
    return data;
  }, refresh);
}

export function useDeclineApplication() {
  const refresh = useRefresh();
  return useSubmit(async ({ user, reason }: { user: number; reason: string }) => {
    const { data, error } = await api.POST('/api/v1/teacher-applications/{user}/decline/', { params: { path: { user } }, body: { reason } });
    if (error || !data) throw new Error(detailOf(error, 'Could not decline that application. Please try again.'));
    return data;
  }, refresh);
}
