/** The school's Academic Intelligence Centre: the Go API's records summed by Python, for the school's leaders. */
import { useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';

export type SchoolIntelligence = components['schemas']['InstitutionIntelligence'];

/** Reads the centre for one school. A failed read is an error to show, never a figure to invent. */
export function useSchoolIntelligence(school: number, enabled = true) {
  return useQuery({
    queryKey: ['school', school, 'intelligence'],
    enabled: enabled && school > 0,
    queryFn: async (): Promise<SchoolIntelligence> => {
      const { data, error } = await api.GET('/api/v1/institution/intelligence/', { params: { query: { institution_id: String(school) } } });
      if (error || !data) throw new Error(error?.detail ?? 'Could not load the Academic Intelligence Centre.');
      return data;
    },
  });
}
