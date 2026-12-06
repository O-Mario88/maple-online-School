/** A school's arranged alternatives from the API (/api/v1/curriculum/schools/{school}/accommodations/), phase 6b. */
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { useSubmit } from '@/lib/api/use-submit';

import type { SchoolAccommodations } from './accommodations';

const key = (school: number) => ['curriculum', 'accommodations', school] as const;

const detailOf = (error: unknown, fallback: string) => (error as { detail?: string } | undefined)?.detail ?? fallback;

/**
 * The school's alternatives, learners and arrangements. Only its headteacher, deputy and director of studies may
 * read them, so the page asks only when the person is one of them (enabled).
 */
export function useSchoolAccommodations(school: number, enabled: boolean) {
  return useQuery({
    queryKey: key(school),
    enabled,
    queryFn: async (): Promise<SchoolAccommodations> => {
      const { data, error } = await api.GET('/api/v1/curriculum/schools/{school}/accommodations/', { params: { path: { school } } });
      if (error || !data) throw new Error(detailOf(error, "Could not load the school's arrangements."));
      return data;
    },
  });
}

/** Arranges an alternative for one of the school's learners, then shows the arrangements the server returns. */
export function useArrange(school: number) {
  const client = useQueryClient();
  return useSubmit(
    async ({ learner, subject, note }: { learner: number; subject: number; note: string }): Promise<SchoolAccommodations> => {
      const { data, error } = await api.POST('/api/v1/curriculum/schools/{school}/accommodations/', {
        params: { path: { school } },
        body: { learner_id: learner, subject_id: subject, note: note.trim() },
      });
      if (error || !data) throw new Error(detailOf(error, 'Could not arrange it. Please try again.'));
      return data;
    },
    (data) => client.setQueryData(key(school), data),
  );
}

/** Withdraws an arrangement; it stays on the list as withdrawn. */
export function useWithdraw(school: number) {
  const client = useQueryClient();
  return useSubmit(
    async (id: number): Promise<SchoolAccommodations> => {
      const { data, error } = await api.POST('/api/v1/curriculum/schools/{school}/accommodations/{id}/withdraw/', { params: { path: { school, id } } });
      if (error || !data) throw new Error(detailOf(error, 'Could not withdraw it. Please try again.'));
      return data;
    },
    (data) => client.setQueryData(key(school), data),
  );
}
