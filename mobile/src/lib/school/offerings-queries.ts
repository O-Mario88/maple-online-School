/** A school's subject matrix from the API (GET /api/v1/curriculum/schools/{school}/offerings/), phase 6a. */
import { useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';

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
