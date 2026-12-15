import { useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';

/** A parent's or learner's Study Credits: Maple's closed-loop prepaid balance for plans and bootcamps. */
export type ApiStudyCredits = components['schemas']['StudyCredits'];

/** The signed-in parent's or learner's Study Credits. */
export function useStudyCredits() {
  return useQuery({
    queryKey: ['study-credits'],
    queryFn: async (): Promise<ApiStudyCredits> => {
      const { data, error } = await api.GET('/api/v1/study-credits/');
      if (error || !data) throw new Error(error?.detail ?? 'Could not load your Study Credits.');
      return data;
    },
  });
}
