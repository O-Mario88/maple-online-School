/**
 * A school's curriculum delivery (GET /api/v1/curriculum/schools/{school}/delivery/) and one class's
 * (…/delivery/classes/{class}/), for the school's leaders; docs/curriculum-cbc.md 7e. Read-only, read again each time.
 */
import { useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';

import type { ClassDeliveryDetail, SchoolDelivery } from './delivery';

/** The school's classes and subjects; only asked for by those who lead the school. */
export function useSchoolDelivery(school: number, enabled: boolean) {
  return useQuery({
    queryKey: ['school', school, 'delivery'],
    enabled: enabled && school > 0,
    queryFn: async (): Promise<SchoolDelivery> => {
      const { data, error } = await api.GET('/api/v1/curriculum/schools/{school}/delivery/', { params: { path: { school } } });
      if (error || !data) throw new Error(error?.detail ?? 'Could not load the school’s curriculum delivery.');
      return data;
    },
  });
}

/** One of the school's classes, topic by topic, with its next steps; 0 reads nothing. */
export function useClassDelivery(school: number, classId: number) {
  return useQuery({
    queryKey: ['school', school, 'delivery', classId],
    enabled: school > 0 && classId > 0,
    queryFn: async (): Promise<ClassDeliveryDetail> => {
      const { data, error } = await api.GET('/api/v1/curriculum/schools/{school}/delivery/classes/{class}/', {
        params: { path: { school, class: classId } },
      });
      if (error || !data) throw new Error(error?.detail ?? 'Could not load this class’s delivery.');
      return data;
    },
  });
}
