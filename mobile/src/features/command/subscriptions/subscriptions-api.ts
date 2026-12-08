/** Every payer's standing and who pays for each plan, for Maple's platform admins (GET /api/v1/command/subscriptions/). */
import { useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';

export function useCommandSubscriptions() {
  return useQuery({
    queryKey: ['command', 'subscriptions'],
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/command/subscriptions/');
      if (error || !data) throw new Error('Could not load subscriptions.');
      return data;
    },
  });
}
