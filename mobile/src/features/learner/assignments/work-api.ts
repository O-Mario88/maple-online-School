import { useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';

import { workFromApi, type WorkRow } from './work-data';

/** The learner's Assignments list (GET /api/v1/learner/work/) as the design's rows. */
export function useLearnerWork() {
  return useQuery({
    queryKey: ['learner', 'work'],
    queryFn: async (): Promise<WorkRow[]> => {
      const { data, error } = await api.GET('/api/v1/learner/work/');
      if (error || !data) throw new Error('Could not load your assignments.');
      return workFromApi(data.results);
    },
  });
}
