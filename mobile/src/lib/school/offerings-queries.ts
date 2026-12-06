/** A school's subject matrix from the API (GET/PUT /api/v1/curriculum/schools/{school}/offerings/), phase 6a. */
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import { useSubmit } from '@/lib/api/use-submit';

import type { SchoolOfferings } from './offerings';

const key = (school: number) => ['curriculum', 'offerings', school] as const;

/** The electives the school offers in each class; only its leaders may read it. */
export function useSchoolOfferings(school: number) {
  return useQuery({
    queryKey: key(school),
    queryFn: async (): Promise<SchoolOfferings> => {
      const { data, error } = await api.GET('/api/v1/curriculum/schools/{school}/offerings/', { params: { path: { school } } });
      if (error || !data) throw new Error(error?.detail ?? "Could not load the school's subjects.");
      return data;
    },
  });
}

/** Saves the electives the school offers in one class, then shows the matrix the server returns. */
export function useSaveOffering(school: number) {
  const client = useQueryClient();
  return useSubmit(
    async ({ cls, subjectIds }: { cls: number; subjectIds: readonly number[] }): Promise<SchoolOfferings> => {
      const { data, error } = await api.PUT('/api/v1/curriculum/schools/{school}/offerings/{class}/', {
        params: { path: { school, class: cls } },
        body: { subject_ids: [...subjectIds] },
      });
      if (error || !data) throw new Error((error as { detail?: string } | undefined)?.detail ?? 'Could not save the subjects. Please try again.');
      return data;
    },
    (data) => client.setQueryData(key(school), data),
  );
}
