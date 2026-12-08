/** What Maple owes teachers and what they withdrew, for Maple's platform admins (GET /api/v1/command/teacher-payouts/). */
import { useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';

export function useTeacherPayouts() {
  return useQuery({
    queryKey: ['command', 'teacher-payouts'],
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/command/teacher-payouts/');
      if (error || !data) throw new Error('Could not load teacher payouts.');
      return data;
    },
  });
}
